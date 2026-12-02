<?php

namespace App\Http\Middleware;

use App\Support\ApiException;
use Closure;

/** Usage: ->middleware('role:Administrator,Farmer/Supplier') */
class RequireRole
{
    public function handle($request, Closure $next, ...$roles)
    {
        $u = $request->attributes->get('auth_user');
        if (!$u || !in_array($u['role'], $roles, true)) {
            throw new ApiException(403, 'You do not have permission to perform this action.');
        }
        return $next($request);
    }
}
