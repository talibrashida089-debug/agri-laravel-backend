<?php

namespace App\Http\Controllers;

use App\Support\ApiException;
use App\Support\Activity;
use App\Support\Responds;
use App\Support\Roles;
use App\Support\Sql;
use App\Support\Stock;
use App\Support\V;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class InventoryController extends Controller
{
    use Responds;

    const INV = ' FROM inventory i JOIN products p ON p.id = i.product_id JOIN users u ON u.id = p.supplier_id JOIN categories c ON c.id = p.category_id';

    private function scope(array $u): ?int
    {
        return $u['role'] === Roles::SUPPLIER ? (int) $u['id'] : null;
    }

    public function list(Request $request)
    {
        $u = $this->user($request);
        $q = $request->query();
        [$page, $limit, $offset] = V::page($q);
        $w = [];
        $p = [];
        $sid = $this->scope($u) ?: ((int) ($q['supplier'] ?? 0) ?: null);
        if ($sid) { $w[] = 'p.supplier_id = ?'; $p[] = $sid; }
        if (!empty($q['q'])) { $w[] = '(p.name LIKE ? OR c.name LIKE ?)'; $l = V::like((string) $q['q']); array_push($p, $l, $l); }
        if (in_array($q['status'] ?? '', ['In Stock', 'Low Stock', 'Out of Stock'], true)) { $w[] = Stock::STATUS_SQL . ' = ?'; $p[] = $q['status']; }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $total = (int) Sql::one('SELECT COUNT(*) c' . self::INV . " $where", $p)['c'];
        $data = Sql::rows('SELECT p.id, p.name, p.unit, p.image_path, c.name AS category, u.name AS supplier, i.quantity, i.low_stock_threshold AS threshold, '
            . Stock::STATUS_SQL . ' AS status, i.updated_at' . self::INV . " $where ORDER BY p.name LIMIT $limit OFFSET $offset", $p);
        return $this->json(V::pageResult($data, $total, $page, $limit, ['summary' => Stock::summary($this->scope($u))]));
    }

    public function adjust(Request $request, $id)
    {
        $u = $this->user($request);
        $d = V::validate($request->all(), [
            'type' => ['type' => 'enum', 'values' => ['stock_in', 'stock_out', 'set'], 'label' => 'Adjustment type'],
            'quantity' => ['type' => 'number', 'label' => 'Quantity', 'min' => 0, 'max' => 9999999],
            'note' => ['max' => 255, 'required' => false, 'nullable' => true],
            'low_stock_threshold' => ['type' => 'number', 'min' => 0, 'max' => 9999999, 'required' => false],
        ]);
        $prod = Sql::one('SELECT id, name, supplier_id FROM products WHERE id = ?', [(int) $id]);
        if (!$prod || ($this->scope($u) && (int) $prod['supplier_id'] !== $this->scope($u))) throw new ApiException(404, 'Product not found.');
        if ($d['type'] !== 'set' && $d['quantity'] <= 0) throw new ApiException(422, 'Please correct the highlighted fields.', ['quantity' => 'Quantity must be greater than 0.']);
        $after = DB::transaction(function () use ($d, $prod, $u) {
            $cur = Sql::one('SELECT quantity FROM inventory WHERE product_id = ? FOR UPDATE', [$prod['id']]);
            $delta = $d['type'] === 'stock_in' ? $d['quantity'] : ($d['type'] === 'stock_out' ? -$d['quantity'] : $d['quantity'] - (float) $cur['quantity']);
            $result = $delta == 0 ? (float) $cur['quantity'] : Stock::applyChange((int) $prod['id'], (float) $delta, $d['type'] === 'set' ? 'adjustment' : $d['type'], null, $d['note'] ?? null, (int) $u['id']);
            if (isset($d['low_stock_threshold'])) Sql::run('UPDATE inventory SET low_stock_threshold = ? WHERE product_id = ?', [$d['low_stock_threshold'], $prod['id']]);
            return $result;
        });
        Activity::log($request, 'Inventory updated', "{$prod['name']}: {$d['type']} {$d['quantity']} → $after");
        return $this->json(['data' => ['product_id' => (int) $prod['id'], 'quantity' => $after]]);
    }

    public function transactions(Request $request)
    {
        $u = $this->user($request);
        $q = $request->query();
        [$page, $limit, $offset] = V::page($q);
        $w = [];
        $p = [];
        if ($this->scope($u)) { $w[] = 'p.supplier_id = ?'; $p[] = $this->scope($u); }
        if (!empty($q['product'])) { $w[] = 't.product_id = ?'; $p[] = (int) $q['product']; }
        if (in_array($q['type'] ?? '', ['initial', 'stock_in', 'stock_out', 'adjustment', 'order_deduct', 'order_restore'], true)) { $w[] = 't.type = ?'; $p[] = $q['type']; }
        if (!empty($q['q'])) { $w[] = '(p.name LIKE ? OR t.reference LIKE ?)'; $l = V::like((string) $q['q']); array_push($p, $l, $l); }
        $where = $w ? 'WHERE ' . implode(' AND ', $w) : '';
        $from = ' FROM inventory_transactions t JOIN products p ON p.id = t.product_id LEFT JOIN users u ON u.id = t.user_id';
        $total = (int) Sql::one("SELECT COUNT(*) c $from $where", $p)['c'];
        $data = Sql::rows("SELECT t.id, t.product_id, p.name AS product, p.unit, t.type, t.quantity_change, t.quantity_after, t.reference, t.note, u.name AS user, t.created_at
            $from $where ORDER BY t.created_at DESC, t.id DESC LIMIT $limit OFFSET $offset", $p);
        return $this->json(V::pageResult($data, $total, $page, $limit));
    }
}
