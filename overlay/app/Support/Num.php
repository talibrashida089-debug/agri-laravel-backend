<?php

namespace App\Support;

/** MySQL DECIMAL values arrive as strings; convert the known numeric fields so the browser gets real numbers. */
class Num
{
    const KEYS = ['price', 'stock', 'quantity', 'threshold', 'low_stock_threshold', 'total_amount', 'unit_price', 'subtotal',
        'quantity_change', 'quantity_after', 'amount', 'qty', 'sales_total', 'ordered_value', 'inventory_units',
        'orders', 'products', 'users', 'low_stock', 'out_of_stock', 'pending_distributions', 'completed_deliveries',
        'suppliers', 'deliveries', 'c', 'total', 'available', 'unavailable', 'low', 'is_available'];

    public static function fix($v)
    {
        if (!is_array($v)) return $v;
        $out = [];
        foreach ($v as $k => $x) {
            $out[$k] = (is_string($k) && is_string($x) && is_numeric($x) && in_array($k, self::KEYS, true)) ? $x + 0 : self::fix($x);
        }
        return $out;
    }

    /** 5.00 -> "5", 2.5 -> "2.5" (for messages) */
    public static function fmt($n): string
    {
        return rtrim(rtrim(number_format((float) $n, 2, '.', ''), '0'), '.');
    }
}
