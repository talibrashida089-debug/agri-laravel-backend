<?php

namespace App\Support;

/** An error that is returned to the browser as JSON: {"error": "...", "errors": {field: message}} */
class ApiException extends \Exception
{
    public function __construct(public int $status, string $message, public ?array $errors = null)
    {
        parent::__construct($message);
    }
}
