<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

/** Thin helpers over Laravel's DB facade. Every query uses bound parameters (prepared statements). */
class Sql
{
    public static function rows(string $sql, array $params = []): array
    {
        return array_map(fn ($r) => (array) $r, DB::select($sql, $params));
    }

    public static function one(string $sql, array $params = []): ?array
    {
        $r = DB::select($sql, $params);
        return $r ? (array) $r[0] : null;
    }

    public static function run(string $sql, array $params = []): int
    {
        return DB::affectingStatement($sql, $params);
    }

    public static function insert(string $sql, array $params = []): int
    {
        DB::insert($sql, $params);
        return (int) DB::getPdo()->lastInsertId();
    }
}
