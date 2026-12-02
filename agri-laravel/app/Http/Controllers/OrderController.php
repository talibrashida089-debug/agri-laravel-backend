<?php

namespace App\Http\Controllers;

use App\Support\ApiException;
use App\Support\Activity;
use App\Support\Num;
use App\Support\Orders;
use App\Support\Ref;
use App\Support\Responds;
use App\Support\Roles;
use App\Support\Sql;
use App\Support\V;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class OrderController extends Controller
{
    use Responds;

    private function parseItems(Request $request): array
    {
        $items = $request->input('items');
        if (!is_array($items) || count($items) < 1) throw new ApiException(422, 'Add at least one product to the order.');
        if (count($items) > 50) throw new ApiException(422, 'An order can contain at most 50 products.');
        $merged = [];
        foreach ($items as $raw) {
            $it = V::validate(is_array($raw) ? $raw : [], ['product_id' => ['type' => 'int', 'min' => 1, 'label' => 'Product'], 'quantity' => ['type' => 'number', 'min' => 0.01, 'max' => 999999, 'label' => 'Quantity']]);
            $merged[$it['product_id']] = round(($merged[$it['product_id']] ?? 0) + $it['quantity'], 2);
        }
        $out = [];
        foreach ($merged as $pid => $qty) $out[] = ['product_id' => $pid, 'quantity' => $qty];
        return $out;
    }

    /** Checks availability + stock and returns priced lines. Does not change stock. */
    private function priceLines(array $items): array
    {
        $out = [];
        foreach ($items as $it) {
            $p = Sql::one('SELECT p.id, p.name, p.unit, p.price, p.is_available, p.supplier_id, i.quantity AS stock, u.status AS supplier_status
                FROM products p JOIN inventory i ON i.product_id = p.id JOIN users u ON u.id = p.supplier_id WHERE p.id = ?', [$it['product_id']]);
            if (!$p || !$p['is_available'] || $p['supplier_status'] !== 'Active') throw new ApiException(409, '“' . ($p ? $p['name'] : 'A product') . '” is no longer available.');
            if ($it['quantity'] > (float) $p['stock']) throw new ApiException(409, 'Only ' . Num::fmt($p['stock']) . ' ' . $p['unit'] . ' of “' . $p['name'] . '” is in stock.');
            $out[] = $it + ['name' => $p['name'], 'unit' => $p['unit'], 'unit_price' => (float) $p['price'], 'supplier_id' => (int) $p['supplier_id'], 'subtotal' => round((float) $p['price'] * $it['quantity'], 2)];
        }
        return $out;
    }

    private function insertItems(int $orderId, array $lines): void
    {
        foreach ($lines as $l) {
            Sql::run('INSERT INTO order_items (order_id,product_id,product_name,unit,unit_price,quantity,subtotal) VALUES (?,?,?,?,?,?,?)',
                [$orderId, $l['product_id'], $l['name'], $l['unit'], $l['unit_price'], $l['quantity'], $l['subtotal']]);
        }
    }

    public function list(Request $request)
    {
        $u = $this->user($request);
        [$page, $limit, $offset] = V::page($request->query());
        [$data, $total, $summary] = Orders::list($u, $request->query(), $limit, $offset);
        return $this->json(V::pageResult($data, $total, $page, $limit, ['summary' => $summary]));
    }

    public function get(Request $request, $id)
    {
        $o = Orders::detail($this->user($request), (int) $id);
        if (!$o) throw new ApiException(404, 'Order not found.');
        return $this->json(['data' => $o]);
    }

    public function create(Request $request)
    {
        $u = $this->user($request);
        $d = V::validate($request->all(), ['delivery_address' => ['label' => 'Delivery address', 'min' => 5, 'max' => 255], 'notes' => ['max' => 500, 'required' => false, 'nullable' => true]]);
        $items = $this->parseItems($request);
        $created = DB::transaction(function () use ($items, $d, $u) {
            $lines = $this->priceLines($items);
            $by = [];
            foreach ($lines as $l) $by[$l['supplier_id']][] = $l;
            $made = [];
            foreach ($by as $supplierId => $group) {
                $total = round(array_sum(array_column($group, 'subtotal')), 2);
                $ref = Ref::make('ORD');
                $oid = Sql::insert('INSERT INTO orders (reference,buyer_id,supplier_id,status,total_amount,delivery_address,notes) VALUES (?,?,?,?,?,?,?)',
                    [$ref, $u['id'], $supplierId, 'Pending', $total, $d['delivery_address'], $d['notes'] ?? null]);
                $this->insertItems($oid, $group);
                Orders::addHistory($oid, 'Pending', 'Order placed', (int) $u['id']);
                $made[] = ['id' => $oid, 'reference' => $ref, 'total_amount' => $total];
            }
            return $made;
        });
        Activity::log($request, 'Order placed', implode(', ', array_column($created, 'reference')));
        return $this->json(['data' => $created, 'message' => count($created) > 1 ? 'Your cart was split into ' . count($created) . ' orders (one per supplier).' : 'Order placed.'], 201);
    }

    /** Edit address/notes and, optionally, items while an order is still Pending. */
    public function update(Request $request, $id)
    {
        $u = $this->user($request);
        $o = Orders::detail($u, (int) $id);
        if (!$o) throw new ApiException(404, 'Order not found.');
        if ($u['role'] === Roles::BUYER && (int) $o['buyer_id'] !== (int) $u['id']) throw new ApiException(404, 'Order not found.');
        if ($o['status'] !== 'Pending') throw new ApiException(409, 'Only pending orders can be edited.');
        $d = V::validate($request->all(), ['delivery_address' => ['label' => 'Delivery address', 'min' => 5, 'max' => 255], 'notes' => ['max' => 500, 'required' => false, 'nullable' => true]]);
        DB::transaction(function () use ($request, $d, $o, $u) {
            Sql::run('UPDATE orders SET delivery_address = ?, notes = ? WHERE id = ?', [$d['delivery_address'], $d['notes'] ?? null, $o['id']]);
            if ($request->has('items')) {
                $lines = $this->priceLines($this->parseItems($request));
                foreach ($lines as $l) if ($l['supplier_id'] !== (int) $o['supplier_id']) throw new ApiException(422, 'All items must come from the same supplier as this order.');
                Sql::run('DELETE FROM order_items WHERE order_id = ?', [$o['id']]);
                $this->insertItems((int) $o['id'], $lines);
                Sql::run('UPDATE orders SET total_amount = ? WHERE id = ?', [round(array_sum(array_column($lines, 'subtotal')), 2), $o['id']]);
                Orders::addHistory((int) $o['id'], 'Pending', 'Order edited', (int) $u['id']);
            }
        });
        Activity::log($request, 'Order edited', $o['reference']);
        return $this->json(['data' => Orders::detail($u, (int) $o['id'])]);
    }

    public function setStatus(Request $request, $id)
    {
        $u = $this->user($request);
        $d = V::validate($request->all(), ['status' => ['type' => 'enum', 'values' => Orders::STATUSES, 'label' => 'Status'], 'note' => ['max' => 255, 'required' => false, 'nullable' => true]]);
        $o = Orders::detail($u, (int) $id);
        if (!$o) throw new ApiException(404, 'Order not found.');
        $role = $u['role'];
        $allowed = $role === Roles::ADMIN
            || ($role === Roles::SUPPLIER && (int) $o['supplier_id'] === (int) $u['id'])
            || ($role === Roles::BUYER && (int) $o['buyer_id'] === (int) $u['id'] && $o['status'] === 'Pending' && $d['status'] === 'Cancelled');
        if (!$allowed) throw new ApiException(403, 'You do not have permission to perform this action.');
        if (in_array($d['status'], ['In Transit', 'Delivered'], true)) throw new ApiException(409, 'In Transit and Delivered are set from the Distribution module.');
        if ($d['status'] === 'Cancelled' && $o['distribution_id']) throw new ApiException(409, 'This order is already assigned to a distributor. Cancel the delivery from the Distribution module.');
        DB::transaction(fn () => Orders::transition((int) $o['id'], $d['status'], (int) $u['id'], $d['note'] ?? null));
        Activity::log($request, 'Order status changed', "{$o['reference']}: {$o['status']} → {$d['status']}");
        return $this->json(['data' => Orders::detail($u, (int) $o['id'])]);
    }
}
