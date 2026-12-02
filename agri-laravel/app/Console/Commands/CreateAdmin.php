<?php

namespace App\Console\Commands;

use App\Http\Controllers\AuthController;
use App\Support\Roles;
use App\Support\Sql;
use App\Support\V;
use App\Support\ApiException;
use Illuminate\Console\Command;

/** Secure first-administrator setup (there is no public admin registration). */
class CreateAdmin extends Command
{
    protected $signature = 'agri:create-admin {--name=} {--email=} {--password=} {--force}';
    protected $description = 'Create an administrator account';

    public function handle(): int
    {
        $exists = (int) Sql::one("SELECT COUNT(*) c FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'Administrator'")['c'];
        if ($exists > 0 && !$this->option('force')) {
            $this->info('An administrator already exists. Add more from the Users page, or run with --force.');
            return self::SUCCESS;
        }
        $name = $this->option('name') ?: $this->ask('Administrator full name');
        $email = $this->option('email') ?: $this->ask('Email');
        $password = $this->option('password') ?: $this->secret('Password (min 8, letters + numbers)');
        try {
            $d = V::validate(['name' => $name, 'email' => $email, 'password' => $password], [
                'name' => ['min' => 2, 'max' => 100, 'label' => 'Name'], 'email' => ['type' => 'email'], 'password' => ['type' => 'password'],
            ]);
        } catch (ApiException $e) {
            foreach ($e->errors ?? [] as $msg) $this->error($msg);
            return self::FAILURE;
        }
        if (Sql::one('SELECT id FROM users WHERE email = ?', [$d['email']])) {
            $this->error('That email already exists.');
            return self::FAILURE;
        }
        AuthController::createUser(Roles::ADMIN, $d['name'], $d['email'], $d['password'], null, null);
        $this->info("Administrator {$d['email']} created. Start the app with: php artisan serve");
        return self::SUCCESS;
    }
}
