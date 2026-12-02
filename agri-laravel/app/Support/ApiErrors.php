<?php

namespace App\Support;

use Illuminate\Http\Request;

/** Turns any exception thrown under /api/* into the JSON shape the frontend expects. */
class ApiErrors
{
    public static function render(\Throwable $e, Request $request)
    {
        if (!$request->is('api/*')) {
            if ($e instanceof \Symfony\Component\HttpKernel\Exception\NotFoundHttpException) {
                return response(file_get_contents(public_path('404.html')), 404)->header('Content-Type', 'text/html; charset=UTF-8');
            }
            return null; // default Laravel handling
        }
        if ($e instanceof ApiException) return self::json($e->getMessage(), $e->status, $e->errors);

        $status = $e instanceof \Symfony\Component\HttpKernel\Exception\HttpExceptionInterface ? $e->getStatusCode() : 0;
        if ($e instanceof \Illuminate\Session\TokenMismatchException || $status === 419) {
            return self::json('Security token missing or expired. Please refresh the page and try again.', 403);
        }
        if ($status === 429) return self::json('Too many requests. Please slow down and try again shortly.', 429);
        if ($status === 413) return self::json('Request body too large.', 413);
        if ($e instanceof \Symfony\Component\HttpKernel\Exception\NotFoundHttpException || $e instanceof \Symfony\Component\HttpKernel\Exception\MethodNotAllowedHttpException) {
            return self::json('Resource not found.', 404);
        }
        if ($e instanceof \Illuminate\Database\QueryException || $e instanceof \PDOException) {
            $code = (int) ($e->errorInfo[1] ?? 0);
            if ($code === 1062) return self::json('That record already exists.', 409);
            if (in_array($code, [1451, 1452], true)) return self::json('This record is linked to other records and cannot be changed this way.', 409);
            if (in_array($code, [2002, 2006, 2013, 1045, 1049], true)) return self::json('Database is unavailable. Please try again shortly.', 503);
        }
        if ($status >= 400 && $status < 500) return self::json('Request could not be completed.', $status);
        report($e);
        $out = ['error' => 'Something went wrong on the server.'];
        if (config('app.debug')) $out['detail'] = $e->getMessage();
        return response()->json($out, 500);
    }

    private static function json(string $msg, int $status, ?array $errors = null)
    {
        return response()->json(['error' => $msg, 'errors' => $errors], $status);
    }
}
