<?php

namespace App\Support;

/** Server-side validation. Throws a 422 ApiException with per-field messages. */
class V
{
    const EMAIL_RE = '/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/';

    /**
     * Rule keys: type (string|email|password|number|int|enum|bool|date), label, required (false = optional),
     * min, max, values, nullable, default.
     */
    public static function validate(array $input, array $schema): array
    {
        $out = [];
        $errors = [];
        foreach ($schema as $key => $r) {
            $label = $r['label'] ?? $key;
            $type = $r['type'] ?? 'string';
            $val = $input[$key] ?? null;
            if (is_string($val) && $type !== 'password') {
                $val = trim($val);
            }
            if ($val === null || $val === '') {
                if (($r['required'] ?? true) === false) {
                    if (array_key_exists('default', $r)) {
                        $out[$key] = $r['default'];
                    } elseif (!empty($r['nullable'])) {
                        $out[$key] = null;
                    }
                    continue;
                }
                $errors[$key] = "$label is required.";
                continue;
            }
            switch ($type) {
                case 'string':
                    if (!is_string($val)) { $errors[$key] = "$label is invalid."; break; }
                    $len = mb_strlen($val);
                    if (!empty($r['min']) && $len < $r['min']) { $errors[$key] = "$label must be at least {$r['min']} characters."; break; }
                    $max = $r['max'] ?? 255;
                    if ($len > $max) { $errors[$key] = "$label must be at most $max characters."; break; }
                    $out[$key] = $val;
                    break;
                case 'email':
                    if (!is_string($val) || !preg_match(self::EMAIL_RE, $val) || strlen($val) > 150) $errors[$key] = 'Enter a valid email address.';
                    else $out[$key] = strtolower($val);
                    break;
                case 'password':
                    if (!is_string($val) || strlen($val) < 8) $errors[$key] = 'Password must be at least 8 characters.';
                    elseif (strlen($val) > 72) $errors[$key] = 'Password must be at most 72 characters.';
                    elseif (!preg_match('/[A-Za-z]/', $val) || !preg_match('/\d/', $val)) $errors[$key] = 'Password must contain at least one letter and one number.';
                    else $out[$key] = $val;
                    break;
                case 'number':
                case 'int':
                    if (!(is_int($val) || is_float($val) || (is_string($val) && is_numeric($val)))) { $errors[$key] = "$label must be a number."; break; }
                    $n = (float) $val;
                    if ($type === 'int' && floor($n) != $n) { $errors[$key] = "$label must be a whole number."; break; }
                    if (isset($r['min']) && $n < $r['min']) { $errors[$key] = "$label must be at least {$r['min']}."; break; }
                    if (isset($r['max']) && $n > $r['max']) { $errors[$key] = "$label must be at most {$r['max']}."; break; }
                    $out[$key] = $type === 'int' ? (int) $n : round($n, 2);
                    break;
                case 'enum':
                    if (!in_array($val, $r['values'], true)) $errors[$key] = "$label is invalid.";
                    else $out[$key] = $val;
                    break;
                case 'bool':
                    $out[$key] = in_array($val, [true, 'true', '1', 1], true);
                    break;
                case 'date':
                    if (!is_string($val) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $val) || strtotime($val) === false) $errors[$key] = "$label must be a valid date (YYYY-MM-DD).";
                    else $out[$key] = $val;
                    break;
                default:
                    $errors[$key] = "$label is invalid.";
            }
        }
        if ($errors) {
            throw new ApiException(422, 'Please correct the highlighted fields.', $errors);
        }
        return $out;
    }

    /** [page, limit, offset] from ?page= & ?limit= */
    public static function page(array $q, int $defLimit = 10): array
    {
        $limit = min(100, max(1, (int) ($q['limit'] ?? 0) ?: $defLimit));
        $page = max(1, (int) ($q['page'] ?? 1));
        return [$page, $limit, ($page - 1) * $limit];
    }

    /** Escapes LIKE wildcards and wraps with %...% */
    public static function like(string $s): string
    {
        return '%' . preg_replace('/[\\\\%_]/', '\\\\$0', $s) . '%';
    }

    public static function pageResult(array $data, int $total, int $page, int $limit, array $extra = []): array
    {
        return ['data' => $data, 'total' => $total, 'page' => $page, 'pages' => max(1, (int) ceil($total / $limit))] + $extra;
    }

    public static function isDate($s): bool
    {
        return is_string($s) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) === 1;
    }
}
