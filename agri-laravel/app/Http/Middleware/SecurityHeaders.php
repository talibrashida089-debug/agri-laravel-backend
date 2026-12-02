<?php

namespace App\Http\Middleware;

use Closure;

/** Content-Security-Policy and other protective headers (the Laravel equivalent of Helmet). */
class SecurityHeaders
{
    public function handle($request, Closure $next)
    {
        $response = $next($request);
        $h = $response->headers;
        $h->set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
        $h->set('X-Content-Type-Options', 'nosniff');
        $h->set('X-Frame-Options', 'DENY');
        $h->set('Referrer-Policy', 'no-referrer');
        if ($request->is('api/*')) $h->set('Cache-Control', 'no-store');
        return $response;
    }
}
