<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Support\ApiException;
use App\Support\Activity;
use App\Support\Responds;
use App\Support\Roles;
use App\Support\Sql;
use App\Support\V;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;

class AuthController extends Controller
{
    use Responds;

    private function publicUser(?array $u): ?array
    {
        return $u ? ['id' => $u['id'], 'name' => $u['name'], 'email' => $u['email'], 'contact' => $u['contact'], 'address' => $u['address'], 'role' => $u['role']] : null;
    }

    private function userById(int $id): ?array
    {
        return Sql::one('SELECT u.id, u.name, u.email, u.contact, u.address, u.status, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?', [$id]);
    }

    public function me(Request $request)
    {
        $user = null;
        if ($uid = $request->session()->get('auth_user_id')) {
            $u = $this->userById((int) $uid);
            if ($u && $u['status'] === 'Active') {
                $user = $this->publicUser($u);
            } else {
                Auth::logout();
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }
        }
        return $this->json(['user' => $user, 'csrfToken' => csrf_token()]);
    }

    public function register(Request $request)
    {
        $in = $request->all();
        $d = V::validate($in, [
            'name' => ['label' => 'Full name', 'min' => 2, 'max' => 100], 'email' => ['type' => 'email'],
            'contact' => ['label' => 'Contact number', 'max' => 30, 'required' => false], 'address' => ['max' => 255, 'required' => false],
            'role' => ['type' => 'enum', 'values' => [Roles::BUYER, Roles::SUPPLIER, Roles::DISTRIBUTOR], 'label' => 'Account role'],
            'password' => ['type' => 'password'],
        ]);
        if (isset($in['confirm']) && $in['confirm'] !== $in['password']) {
            throw new ApiException(422, 'Please correct the highlighted fields.', ['confirm' => 'Passwords do not match.']);
        }
        if (Sql::one('SELECT id FROM users WHERE email = ?', [$d['email']])) {
            throw new ApiException(422, 'Please correct the highlighted fields.', ['email' => 'This email is already registered.']);
        }
        $id = $this->createUser($d['role'], $d['name'], $d['email'], $d['password'], $d['contact'] ?? null, $d['address'] ?? null);
        Activity::log($request, 'User registered', "{$d['name']} joined as {$d['role']}", $id);
        return $this->json(['message' => 'Account created. You can sign in now.'], 201);
    }

    public static function createUser(string $role, string $name, string $email, string $password, ?string $contact, ?string $address, string $status = 'Active'): int
    {
        $roleId = Sql::one('SELECT id FROM roles WHERE name = ?', [$role])['id'];
        return Sql::insert('INSERT INTO users (role_id,name,email,password,contact,address,status) VALUES (?,?,?,?,?,?,?)',
            [$roleId, $name, $email, Hash::make($password), $contact, $address, $status]);
    }

    public function login(Request $request)
    {
        $email = $request->input('email');
        $password = $request->input('password');
        if (!is_string($email) || !is_string($password) || $email === '' || $password === '') {
            throw new ApiException(422, 'Enter your email and password.');
        }
        $key = 'login|' . $request->ip();
        if (RateLimiter::tooManyAttempts($key, 10)) {
            throw new ApiException(429, 'Too many sign-in attempts. Please wait 15 minutes and try again.');
        }
        $u = Sql::one('SELECT u.id, u.name, u.status, u.password, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email = ?', [strtolower(trim($email))]);
        static $dummy = null;
        $dummy = $dummy ?? Hash::make('not-a-real-password-1'); // equalizes timing for unknown emails
        $ok = Hash::check($password, $u ? $u['password'] : $dummy);
        if (!$u || !$ok) {
            RateLimiter::hit($key, 900);
            Activity::log($request, 'Failed login', 'Failed sign-in attempt for ' . mb_substr($email, 0, 100), null);
            throw new ApiException(401, 'Invalid email or password.');
        }
        if ($u['status'] !== 'Active') throw new ApiException(403, 'This account is deactivated. Contact an administrator.');
        RateLimiter::clear($key);
        $request->session()->put('auth_user_id', (int) $u['id']);
        $request->session()->regenerate(); // prevents session fixation
        Sql::run('UPDATE users SET last_login = NOW() WHERE id = ?', [$u['id']]);
        Activity::log($request, 'User signed in', "{$u['name']} ({$u['role']})", $u['id']);
        return $this->json(['user' => $this->publicUser($this->userById((int) $u['id'])), 'csrfToken' => csrf_token()]);
    }

    public function logout(Request $request)
    {
        $uid = $request->session()->get('auth_user_id');
        if ($uid) Activity::log($request, 'User signed out', '', (int) $uid);
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        return $this->json(['message' => 'Signed out.']);
    }

    public function forgot(Request $request)
    {
        $d = V::validate($request->all(), ['email' => ['type' => 'email']]);
        $u = Sql::one('SELECT id, name, email, status FROM users WHERE email = ?', [$d['email']]);
        if ($u && $u['status'] === 'Active') {
            $token = bin2hex(random_bytes(32));
            $hash = hash('sha256', $token);
            Sql::run('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [$u['id']]);
            Sql::run('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?,?,DATE_ADD(NOW(), INTERVAL 1 HOUR))', [$u['id'], $hash]);
            $link = rtrim(config('app.url'), '/') . '/reset.html?token=' . $token;
            try {
                Mail::raw("Hi {$u['name']},\n\nUse this link to reset your password (valid for 1 hour):\n$link\n\nIf you did not request this, you can ignore this email.",
                    function ($m) use ($u) { $m->to($u['email'])->subject('Reset your AgriDistribute password'); });
            } catch (\Throwable $e) {
                error_log('[mail] ' . $e->getMessage());
            }
            if (config('mail.default') === 'log') error_log("[password reset] Reset link for {$u['email']}: $link"); // local demo: no SMTP configured
            Activity::log($request, 'Password reset requested', $u['email'], $u['id']);
        }
        // Same response either way: do not reveal which emails are registered.
        return $this->json(['message' => 'If that email is registered, a password reset link has been sent.']);
    }

    public function reset(Request $request)
    {
        $d = V::validate($request->all(), ['token' => ['max' => 128], 'password' => ['type' => 'password']]);
        $hash = hash('sha256', $d['token']);
        DB::transaction(function () use ($d, $hash) {
            $r = Sql::one('SELECT id, user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() FOR UPDATE', [$hash]);
            if (!$r) throw new ApiException(400, 'This reset link is invalid or has expired. Please request a new one.');
            Sql::run('UPDATE users SET password = ? WHERE id = ?', [Hash::make($d['password']), $r['user_id']]);
            Sql::run('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [$r['id']]);
        });
        return $this->json(['message' => 'Password updated. You can sign in now.']);
    }

    public function updateProfile(Request $request)
    {
        $u = $this->user($request);
        $d = V::validate($request->all(), ['name' => ['label' => 'Full name', 'min' => 2, 'max' => 100], 'contact' => ['max' => 30, 'required' => false, 'nullable' => true], 'address' => ['max' => 255, 'required' => false, 'nullable' => true]]);
        Sql::run('UPDATE users SET name=?, contact=?, address=? WHERE id=?', [$d['name'], $d['contact'] ?? null, $d['address'] ?? null, $u['id']]);
        Activity::log($request, 'Profile updated', $u['email']);
        return $this->json(['user' => $this->publicUser($this->userById((int) $u['id']))]);
    }

    public function changePassword(Request $request)
    {
        $u = $this->user($request);
        $d = V::validate($request->all(), ['current' => ['label' => 'Current password', 'type' => 'password'], 'password' => ['type' => 'password']]);
        $row = Sql::one('SELECT password FROM users WHERE id = ?', [$u['id']]);
        if (!Hash::check($d['current'], $row['password'])) {
            throw new ApiException(422, 'Please correct the highlighted fields.', ['current' => 'Current password is incorrect.']);
        }
        Sql::run('UPDATE users SET password = ? WHERE id = ?', [Hash::make($d['password']), $u['id']]);
        Activity::log($request, 'Password changed', $u['email']);
        return $this->json(['message' => 'Password changed.']);
    }
}
