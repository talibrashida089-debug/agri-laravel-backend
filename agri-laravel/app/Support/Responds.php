<?php

namespace App\Support;

trait Responds
{
    protected function json($data, int $status = 200)
    {
        return response()->json(Num::fix($data), $status);
    }

    /** The signed-in user row (set by the api.auth middleware). */
    protected function user($request): array
    {
        return $request->attributes->get('auth_user');
    }
}
