<?php

namespace App\Http\Controllers;

use App\Support\ApiException;
use App\Support\Activity;
use App\Support\Responds;
use App\Support\Roles;
use App\Support\Sql;
use App\Support\V;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class UserController extends Controller
{
    use Responds;

    const BASE = 'SELECT u.id, u.name, u.email, u.contact, u.address, u.status, u.last_login, u.created_at, r.name AS role
        FROM users u JOIN roles r ON r.id = u.role_id';

    private function byId(int $id): ?array
    {
        return Sql::one(self::BASE . ' WHERE u.id = ?', [$id]);
    }

    public function list(Request $request)
    {
        [$page, $limit, $offset] = V::page($request->query());
        $q = $request->query();
        $w = [];
        $p = [];
        if (!empty($q['q'])) { $w[] = '(u.name LIKE ? OR u.email LIKE ? OR u.contact LIKE ?)'; $l = V::like((string) $q['q']); array_push($p, $l, $l, $l); }
        if (in_array($q['role'] ?? '', Roles::ALL, true)) { $w[] = 'r.name = ?'; $p[] = $q['role']; }
        if (in_array($q['status'] ?? '', ['Active', 'Inactive'], true)) { $w[] = 'u.status = ?'; $p[] = $q['status']; }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $total = (int) Sql::one("SELECT COUNT(*) c FROM users u JOIN roles r ON r.id = u.role_id $where", $p)['c'];
        $data = Sql::rows(self::BASE . " $where ORDER BY u.created_at DESC, u.id DESC LIMIT $limit OFFSET $offset", $p);
        $summary = [];
        foreach (Sql::rows('SELECT r.name role, COUNT(u.id) c FROM roles r LEFT JOIN users u ON u.role_id = r.id GROUP BY r.name') as $s) $summary[$s['role']] = (int) $s['c'];
        return $this->json(V::pageResult($data, $total, $page, $limit, ['summary' => $summary]));
    }

    /** Active users for dropdowns (assign distributors / choose suppliers). */
    public function options(Request $request)
    {
        $me = $this->user($request);
        $role = $request->query('role');
        if (!in_array($role, [Roles::DISTRIBUTOR, Roles::SUPPLIER], true)) throw new ApiException(422, 'Invalid role filter.');
        if ($me['role'] === Roles::DISTRIBUTOR && $role !== Roles::DISTRIBUTOR) throw new ApiException(403, 'You do not have permission to perform this action.');
        $rows = Sql::rows("SELECT u.id, u.name FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = ? AND u.status = 'Active' ORDER BY u.name LIMIT 100", [$role]);
        return $this->json(['data' => $rows]);
    }

    public function get(Request $request, $id)
    {
        $u = $this->byId((int) $id);
        if (!$u) throw new ApiException(404, 'User not found.');
        return $this->json(['data' => $u]);
    }

    public function create(Request $request)
    {
        $d = V::validate($request->all(), [
            'name' => ['min' => 2, 'max' => 100, 'label' => 'Full name'], 'email' => ['type' => 'email'],
            'contact' => ['max' => 30, 'required' => false], 'address' => ['max' => 255, 'required' => false],
            'role' => ['type' => 'enum', 'values' => Roles::ALL], 'password' => ['type' => 'password'],
        ]);
        if (Sql::one('SELECT id FROM users WHERE email = ?', [$d['email']])) {
            throw new ApiException(422, 'Please correct the highlighted fields.', ['email' => 'This email is already registered.']);
        }
        $id = AuthController::createUser($d['role'], $d['name'], $d['email'], $d['password'], $d['contact'] ?? null, $d['address'] ?? null);
        Activity::log($request, 'User created', "{$d['name']} ({$d['role']})");
        return $this->json(['data' => $this->byId($id)], 201);
    }

    public function update(Request $request, $id)
    {
        $id = (int) $id;
        $me = $this->user($request);
        $target = $this->byId($id);
        if (!$target) throw new ApiException(404, 'User not found.');
        $d = V::validate($request->all(), [
            'name' => ['min' => 2, 'max' => 100, 'label' => 'Full name'], 'contact' => ['max' => 30, 'required' => false, 'nullable' => true],
            'address' => ['max' => 255, 'required' => false, 'nullable' => true], 'role' => ['type' => 'enum', 'values' => Roles::ALL],
            'status' => ['type' => 'enum', 'values' => ['Active', 'Inactive']], 'password' => ['type' => 'password', 'required' => false],
        ]);
        $losingAdmin = $target['role'] === Roles::ADMIN && $target['status'] === 'Active' && ($d['role'] !== Roles::ADMIN || $d['status'] !== 'Active');
        if ($id === (int) $me['id'] && ($d['role'] !== $target['role'] || $d['status'] !== 'Active')) {
            throw new ApiException(422, 'You cannot change your own role or deactivate your own account.');
        }
        if ($losingAdmin) {
            $n = (int) Sql::one("SELECT COUNT(*) c FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'Administrator' AND u.status = 'Active'")['c'];
            if ($n <= 1) throw new ApiException(422, 'At least one active administrator is required.');
        }
        $roleId = Sql::one('SELECT id FROM roles WHERE name = ?', [$d['role']])['id'];
        Sql::run('UPDATE users SET name=?, contact=?, address=?, role_id=?, status=? WHERE id=?', [$d['name'], $d['contact'] ?? null, $d['address'] ?? null, $roleId, $d['status'], $id]);
        if (!empty($d['password'])) Sql::run('UPDATE users SET password=? WHERE id=?', [Hash::make($d['password']), $id]);
        Activity::log($request, 'User updated', "{$target['email']} → {$d['role']}, {$d['status']}" . (!empty($d['password']) ? ', password reset' : ''));
        return $this->json(['data' => $this->byId($id)]);
    }
}
