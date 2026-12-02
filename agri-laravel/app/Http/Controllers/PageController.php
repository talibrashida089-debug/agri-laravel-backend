<?php

namespace App\Http\Controllers;

use App\Support\Sql;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use App\Http\Controllers\Controller;

/** Serves the protected HTML pages only to signed-in users of the right kind (staff vs buyer) */
class PageController extends Controller
{
    const PAGES = ['dashboard.html' => 'staff', 'page.html' => 'staff', 'reports.html' => 'staff', 'marketplace.html' => 'buyer'];

    public function home()
    {
        return response()->file(public_path('index.html'));
    }

    public function protectedPage(Request $request)
    {
        $path = $request->path();
        $rule = self::PAGES[$path] ?? null;
        if (!$rule) abort(404);
        $uid = $request->session()->get('auth_user_id');
        $u = $uid ? Sql::one("SELECT r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND u.status = 'Active'", [$uid]) : null;
        if (!$u) return redirect('/login.html');
        if (($rule === 'buyer') !== ($u['role'] === 'Buyer')) return redirect($u['role'] === 'Buyer' ? '/marketplace.html' : '/dashboard.html');
        return response()->file(resource_path('pages/' . $path), ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }
}
