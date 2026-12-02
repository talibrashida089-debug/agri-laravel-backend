<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\CategoryController;
use App\Http\Controllers\DistributionController;
use App\Http\Controllers\InventoryController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\PageController;
use App\Http\Controllers\ProductController;
use App\Http\Controllers\PublicController;
use App\Http\Controllers\ReportController;
use App\Http\Controllers\UserController;
use App\Support\Roles;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| AgriDistribute routes
|--------------------------------------------------------------------------
| The JSON API lives under /api and uses the "web" middleware group on purpose:
| that gives it sessions, encrypted cookies and CSRF protection (X-CSRF-TOKEN header).
*/

// Landing page + protected HTML pages (staff dashboard/reports/modules, buyer marketplace)
Route::get('/', [PageController::class, 'home']);
foreach (array_keys(PageController::PAGES) as $page) {
    Route::get('/' . $page, [PageController::class, 'protectedPage']);
}


Route::prefix('api')->middleware('throttle:300,1,api')->group(function () {
    // ---- public / auth ----
    Route::get('auth/me', [AuthController::class, 'me']);
    Route::post('auth/register', [AuthController::class, 'register'])->middleware('throttle:20,60,register');
    Route::post('auth/login', [AuthController::class, 'login']);
    Route::post('auth/logout', [AuthController::class, 'logout']);
    Route::post('auth/forgot', [AuthController::class, 'forgot'])->middleware('throttle:10,60,sensitive');
    Route::post('auth/reset', [AuthController::class, 'reset'])->middleware('throttle:10,60,sensitive');
    Route::get('public/products', [PublicController::class, 'products']);
    Route::get('public/categories', [PublicController::class, 'categories']);
    Route::get('public/stats', [PublicController::class, 'stats']);

    // ---- everything below requires a signed-in, active user ----
    Route::middleware('api.auth')->group(function () {
        Route::put('auth/profile', [AuthController::class, 'updateProfile']);
        Route::put('auth/password', [AuthController::class, 'changePassword'])->middleware('throttle:10,60,sensitive');
        Route::get('notifications', [ReportController::class, 'notifications']);
        Route::get('units', [ProductController::class, 'units']);
        Route::get('categories', [CategoryController::class, 'list']);

        // users + audit log (administrator)
        Route::get('users/options', [UserController::class, 'options'])->middleware('role:' . Roles::ADMIN . ',' . Roles::DISTRIBUTOR);
        Route::middleware('role:' . Roles::ADMIN)->group(function () {
            Route::get('users', [UserController::class, 'list']);
            Route::post('users', [UserController::class, 'create']);
            Route::get('users/{id}', [UserController::class, 'get'])->whereNumber('id');
            Route::put('users/{id}', [UserController::class, 'update'])->whereNumber('id');
            Route::get('activity', [ReportController::class, 'activity']);
            Route::post('categories', [CategoryController::class, 'create']);
            Route::put('categories/{id}', [CategoryController::class, 'update'])->whereNumber('id');
            Route::delete('categories/{id}', [CategoryController::class, 'remove'])->whereNumber('id');
        });

        // products + inventory (administrator, supplier)
        Route::middleware('role:' . Roles::ADMIN . ',' . Roles::SUPPLIER)->group(function () {
            Route::get('products', [ProductController::class, 'list']);
            Route::get('products/{id}', [ProductController::class, 'get'])->whereNumber('id');
            Route::post('products', [ProductController::class, 'create']);
            Route::put('products/{id}', [ProductController::class, 'update'])->whereNumber('id');
            Route::delete('products/{id}', [ProductController::class, 'remove'])->whereNumber('id');
            Route::get('inventory', [InventoryController::class, 'list']);
            Route::get('inventory/transactions', [InventoryController::class, 'transactions']);
            Route::post('inventory/{id}/adjust', [InventoryController::class, 'adjust'])->whereNumber('id');
        });

        // orders
        Route::get('orders', [OrderController::class, 'list']);
        Route::post('orders', [OrderController::class, 'create'])->middleware('role:' . Roles::BUYER);
        Route::get('orders/{id}', [OrderController::class, 'get'])->whereNumber('id');
        Route::put('orders/{id}', [OrderController::class, 'update'])->whereNumber('id')->middleware('role:' . Roles::ADMIN . ',' . Roles::BUYER);
        Route::patch('orders/{id}/status', [OrderController::class, 'setStatus'])->whereNumber('id')->middleware('role:' . Roles::ADMIN . ',' . Roles::SUPPLIER . ',' . Roles::BUYER);

        // distribution
        Route::get('distributions', [DistributionController::class, 'list'])->middleware('role:' . Roles::ADMIN . ',' . Roles::DISTRIBUTOR . ',' . Roles::SUPPLIER);
        Route::post('distributions', [DistributionController::class, 'create'])->middleware('role:' . Roles::ADMIN . ',' . Roles::DISTRIBUTOR);
        Route::put('distributions/{id}', [DistributionController::class, 'reassign'])->whereNumber('id')->middleware('role:' . Roles::ADMIN);
        Route::patch('distributions/{id}/status', [DistributionController::class, 'setStatus'])->whereNumber('id')->middleware('role:' . Roles::ADMIN . ',' . Roles::DISTRIBUTOR);

        // reports
        Route::middleware('role:' . Roles::ADMIN . ',' . Roles::SUPPLIER . ',' . Roles::DISTRIBUTOR)->group(function () {
            Route::get('reports/summary', [ReportController::class, 'summary']);
            Route::get('reports/dashboard', [ReportController::class, 'dashboardExtras']);
            Route::get('reports/export', [ReportController::class, 'exportCsv']);
        });
    });
});
