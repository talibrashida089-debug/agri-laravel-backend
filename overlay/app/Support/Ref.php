<?php

namespace App\Support;

class Ref
{
    /** e.g. ORD-20261201-K7M3P */
    public static function make(string $prefix): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $s = '';
        for ($i = 0; $i < 5; $i++) $s .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        return $prefix . '-' . date('Ymd') . '-' . $s;
    }
}
