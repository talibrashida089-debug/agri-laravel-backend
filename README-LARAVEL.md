# AgriDistribute — Laravel backend (replaces Node.js/Express)

Same system, same screens, same database design. Only the backend changes: **Node.js/Express → Laravel (PHP) + MySQL**.
Your old Node folder (`agri`) stays untouched — you will build a NEW folder called `agri-laravel`.

## What you need (one time)
| Tool | Check it with | Needed |
|---|---|---|
| PHP **8.2 or newer** (XAMPP 8.2+ includes it) | `php -v` | yes |
| **Composer** (PHP package installer) — https://getcomposer.org → *Composer-Setup.exe* | `composer -V` | yes |
| MySQL (XAMPP) | XAMPP Control Panel → MySQL **Start** | yes |
| Node.js (only for the optional test) | `node -v` | optional |

If `php -v` says *"php is not recognized"*: add `C:\xampp\php` to the Windows PATH (Start → "Edit the system environment variables" → Environment Variables → Path → New → `C:\xampp\php`), then open a NEW terminal.
If PHP is older than 8.2, update XAMPP (download the PHP 8.2/8.3 build) first.

## Step by step
**1. Create the Laravel project** (open a terminal in Downloads, or any folder you like)
```
composer create-project laravel/laravel:^12.0 agri-laravel
```
Wait several minutes (it downloads packages). A new folder `agri-laravel` appears.

**2. Copy the AgriDistribute files into it**
Unzip this package. Inside you have a folder named `overlay`.
Copy EVERYTHING inside `overlay` into `agri-laravel` and choose **"Replace the files in the destination"** when Windows asks.
(Or in the terminal, from the folder that contains both: `xcopy /E /Y overlay\* agri-laravel\`)

What this adds/replaces: `app/`, `bootstrap/app.php`, `routes/web.php`, `database/migrations/`, `resources/pages/`, and `public/` (your whole frontend, Bootstrap and Chart.js included).

**3. Open the project in VS Code**: File → Open Folder → `agri-laravel` (the folder that contains `artisan`).

**4. Edit the `.env` file** (it already exists). Find the database part and make it look like this
(delete the `#` in front of the lines; the default says `sqlite`, change it to `mysql`):
```
APP_NAME=AgriDistribute
APP_URL=http://localhost:8000
APP_TIMEZONE=Asia/Manila

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=agri_laravel
DB_USERNAME=root
DB_PASSWORD=

SESSION_DRIVER=database
```
Leave `APP_KEY=` as it is (Composer already generated it). Save with **Ctrl+S**.

**5. Create the database**
Start **MySQL** in XAMPP, open http://localhost/phpmyadmin → *New* → name `agri_laravel` → collation `utf8mb4_unicode_ci` → *Create*.
(Use a NEW name; do not reuse `agri_distribution` from the Node version.)

**6. Create the tables**
```
php artisan migrate
```
You should see `2026_12_01_000000_create_agri_tables ... DONE`.

**7. Create your administrator**
```
php artisan agri:create-admin --name="Rashida" --email="talibrashida089@gmail.com" --password="Admin12345"
```
(or just `php artisan agri:create-admin` and answer the questions). Use your own password (8+ characters, letters + numbers).

**8. Start the system**
```
php artisan serve
```
Open **http://localhost:8000** and sign in. Keep the terminal open; stop with Ctrl+C.

**9. (Optional) run the automatic test** — with the server running, in a second terminal:
```
set TEST_ADMIN_EMAIL=talibrashida089@gmail.com
set TEST_ADMIN_PASSWORD=Admin12345
node tests/smoke.js
```
It prints ✓ / ✗ for ~100 checks (login, roles, uploads, stock, orders, deliveries, reports). It creates "ZZ Test" records.

## What replaced what
| Node.js version | Laravel version |
|---|---|
| `server/routes/index.js` | `routes/web.php` (API under `/api`) |
| `server/controllers/*.js` | `app/Http/Controllers/*.php` |
| auth + role middleware | `app/Http/Middleware/ApiAuth.php`, `RequireRole.php` |
| helmet (security headers) | `app/Http/Middleware/SecurityHeaders.php` |
| `models/*.js`, utils | `app/Support/*.php` |
| bcrypt | Laravel `Hash` (bcrypt) |
| sessions + CSRF | Laravel sessions (MySQL `sessions` table) + built-in CSRF |
| rate limiting | Laravel `throttle` middleware + `RateLimiter` |
| `database/schema.sql` | `database/migrations/…create_agri_tables.php` |
| `npm run create-admin` | `php artisan agri:create-admin` |
| `npm start` | `php artisan serve` |

## Troubleshooting
| Message | Fix |
|---|---|
| `could not find driver` | In `C:\xampp\php\php.ini` remove the `;` before `extension=pdo_mysql` (and `extension=mbstring`, `extension=openssl`, `extension=fileinfo`), save, restart the terminal. |
| `Unknown database 'agri_laravel'` | Do step 5 (create the database in phpMyAdmin). |
| `Access denied for user` | `DB_USERNAME` / `DB_PASSWORD` in `.env` do not match your MySQL login. |
| `Connection refused` | MySQL is not started in XAMPP. |
| `No application encryption key` | run `php artisan key:generate` |
| `Table 'users' already exists` | You reused an old database. Create a fresh one or run `php artisan migrate:fresh`. |
| After editing `.env` nothing changes | run `php artisan config:clear` |
| "Security token missing or expired" | Refresh the page (Ctrl+F5) and try again. |
| Photo upload says "too large" under 3 MB | In `php.ini` set `upload_max_filesize=8M` and `post_max_size=10M`, restart `php artisan serve`. |
| Port 8000 busy | `php artisan serve --port=8001` and use that address (also change `APP_URL`). |
| Forgot-password link | printed in the `php artisan serve` terminal and saved in `storage/logs/laravel.log` (no email server needed for the demo). |
| Any other error | Take a screenshot of the terminal and of `storage/logs/laravel.log` (last lines) and send it. |

## Honest testing note
I could not install Laravel itself in my build environment (no access to the Composer package list), so the Laravel files were
verified differently: PHP 8.3 syntax check on every file, the migration SQL imported into MySQL/MariaDB, and the full controller
code run against a real MySQL database through a small stand-in for Laravel's core. With it, all 101 automatic API checks and
all page / click-through checks passed — identical results to the Node version. The remaining risk is only the Laravel glue
(routes file, middleware registration, `bootstrap/app.php`). If anything errors the first time you run it, send me the message.
