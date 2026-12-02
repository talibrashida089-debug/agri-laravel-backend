<?php

namespace App\Providers;

use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Time zone for PHP and MySQL timestamps. Set APP_TIMEZONE in .env (default Asia/Manila = +08:00).
        $tz = env('APP_TIMEZONE', 'Asia/Manila');
        if (!in_array($tz, \DateTimeZone::listIdentifiers(), true)) $tz = 'Asia/Manila';
        config(['app.timezone' => $tz]);
        date_default_timezone_set($tz);
        config(['database.connections.mysql.timezone' => (new \DateTime('now', new \DateTimeZone($tz)))->format('P')]);
        // "Remember me" keeps the user signed in for 7 days (minutes).
        config(['auth.guards.web.remember' => 10080]);
    }

    public function boot(): void
    {
        //
    }
}
