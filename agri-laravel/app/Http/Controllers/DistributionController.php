<?php

namespace App\Http\Controllers;

use App\Support\ApiException;
use App\Support\Activity;
use App\Support\Orders;
use App\Support\Ref;
use App\Support\Responds;
use App\Support\Roles;
use App\Support\Sql;
use App\Support\V;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DistributionController extends Controller
{
    use Responds;

    const STATUSES = ['Assigned', 'In Transit', 'Delivered', 'Failed', 'Returned'];
    const DFLOW = ['Assigned' => ['In Transit', 'Returned'], 'In Transit' => ['Delivered', 'Failed'], 'Failed' => ['In Transit', 'Returned']];
    const FROM = ' FROM distributions d JOIN orders o ON o.id = d.order_id JOIN users b ON b.id = o.buyer_id JOIN users s ON s.id = o.supplier_id JOIN users u ON u.id = d.distributor_id';
    const COLS = 'd.id, d.reference, d.status, d.destination, d.assigned_at, d.delivered_at, d.distributor_id, u.name AS distributor,
      o.id AS order_id, o.reference AS order_ref, o.status AS order_status, o.total_amount, b.name AS buyer, s.name AS supplier';

    private function scope(array $u): array
    {
        if ($u['role'] === Roles::ADMIN) return ['1=1', []];
        if ($u['role'] === Roles::DISTRIBUTOR) return ['d.distributor_id = ?', [$u['id']]];
        if ($u['role'] === Roles::SUPPLIER) return ['o.supplier_id = ?', [$u['id']]];
        return ['1=0', []];
    }

    private function track(int $id, string $status, ?string $note, ?int $userId): void
    {
        Sql::run('INSERT INTO distribution_tracking (distribution_id,status,note,user_id) VALUES (?,?,?,?)', [$id, $status, $note, $userId]);
    }

    private function getOne(array $u, int $id): ?array
    {
        [$ssql, $sp] = $this->scope($u);
        return Sql::one('SELECT ' . self::COLS . self::FROM . " WHERE d.id = ? AND $ssql", array_merge([$id], $sp));
    }

    private function activeDistributor(int $id): ?array
    {
        return Sql::one("SELECT u.id, u.name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND r.name = 'Distributor' AND u.status = 'Active'", [$id]);
    }

    public function list(Request $request)
    {
        $u = $this->user($request);
        $q = $request->query();
        [$page, $limit, $offset] = V::page($q);
        [$ssql, $sp] = $this->scope($u);
        $w = [$ssql];
        $p = $sp;
        if (!empty($q['q'])) { $w[] = '(d.reference LIKE ? OR o.reference LIKE ? OR b.name LIKE ? OR d.destination LIKE ?)'; $l = V::like((string) $q['q']); array_push($p, $l, $l, $l, $l); }
        if (in_array($q['status'] ?? '', self::STATUSES, true)) { $w[] = 'd.status = ?'; $p[] = $q['status']; }
        if ($u['role'] === Roles::ADMIN && (int) ($q['distributor'] ?? 0)) { $w[] = 'd.distributor_id = ?'; $p[] = (int) $q['distributor']; }
        if (V::isDate($q['from'] ?? null)) { $w[] = 'DATE(d.assigned_at) >= ?'; $p[] = $q['from']; }
        if (V::isDate($q['to'] ?? null)) { $w[] = 'DATE(d.assigned_at) <= ?'; $p[] = $q['to']; }
        $where = 'WHERE ' . implode(' AND ', $w);
        $total = (int) Sql::one('SELECT COUNT(*) c' . self::FROM . " $where", $p)['c'];
        $data = Sql::rows('SELECT ' . self::COLS . self::FROM . " $where ORDER BY d.assigned_at DESC, d.id DESC LIMIT $limit OFFSET $offset", $p);
        $summary = [];
        foreach (Sql::rows('SELECT d.status, COUNT(*) c' . self::FROM . " WHERE $ssql GROUP BY d.status", $sp) as $s) $summary[$s['status']] = (int) $s['c'];
        return $this->json(V::pageResult($data, $total, $page, $limit, ['summary' => $summary]));
    }

    public function create(Request $request)
    {
        $u = $this->user($request);
        $d = V::validate($request->all(), ['order_id' => ['type' => 'int', 'min' => 1, 'label' => 'Order'], 'distributor_id' => ['type' => 'int', 'min' => 1, 'label' => 'Distributor', 'required' => $u['role'] === Roles::ADMIN]]);
        $distributorId = $u['role'] === Roles::DISTRIBUTOR ? (int) $u['id'] : ($d['distributor_id'] ?? 0);
        $dist = $this->activeDistributor((int) $distributorId);
        if (!$dist) throw new ApiException(422, 'Please correct the highlighted fields.', ['distributor_id' => 'Choose an active distributor.']);
        $ref = Ref::make('DEL');
        try {
            DB::transaction(function () use ($d, $dist, $ref, $u) {
                $o = Sql::one('SELECT id, reference, status, delivery_address FROM orders WHERE id = ? FOR UPDATE', [$d['order_id']]);
                if (!$o) throw new ApiException(404, 'Order not found.');
                if ($o['status'] !== 'Ready for Distribution') throw new ApiException(409, 'Only orders that are “Ready for Distribution” can be assigned.');
                if (Sql::one('SELECT id FROM distributions WHERE order_id = ?', [$o['id']])) throw new ApiException(409, 'This order is already assigned to a distributor.');
                $id = Sql::insert('INSERT INTO distributions (reference,order_id,distributor_id,destination,status) VALUES (?,?,?,?,?)', [$ref, $o['id'], $dist['id'], $o['delivery_address'], 'Assigned']);
                $this->track($id, 'Assigned', 'Assigned to ' . $dist['name'], (int) $u['id']);
                Orders::addHistory((int) $o['id'], 'Ready for Distribution', 'Assigned to distributor ' . $dist['name'], (int) $u['id']);
            });
        } catch (\Illuminate\Database\QueryException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1062) throw new ApiException(409, 'This order was just assigned to another distributor.');
            throw $e;
        }
        Activity::log($request, 'Distribution assigned', "$ref → {$dist['name']}");
        return $this->json(['message' => "Delivery $ref assigned to {$dist['name']}."], 201);
    }

    public function reassign(Request $request, $id)
    {
        $u = $this->user($request);
        $d = V::validate($request->all(), ['distributor_id' => ['type' => 'int', 'min' => 1, 'label' => 'Distributor']]);
        $cur = $this->getOne($u, (int) $id);
        if (!$cur) throw new ApiException(404, 'Delivery not found.');
        if ($cur['status'] !== 'Assigned') throw new ApiException(409, 'Only deliveries that have not started can be reassigned.');
        $dist = $this->activeDistributor($d['distributor_id']);
        if (!$dist) throw new ApiException(422, 'Please correct the highlighted fields.', ['distributor_id' => 'Choose an active distributor.']);
        DB::transaction(function () use ($dist, $cur, $u) {
            Sql::run('UPDATE distributions SET distributor_id = ? WHERE id = ?', [$dist['id'], $cur['id']]);
            $this->track((int) $cur['id'], 'Assigned', 'Reassigned to ' . $dist['name'], (int) $u['id']);
        });
        Activity::log($request, 'Distribution reassigned', "{$cur['reference']} → {$dist['name']}");
        return $this->json(['message' => 'Distributor updated.']);
    }

    public function setStatus(Request $request, $id)
    {
        $u = $this->user($request);
        $d = V::validate($request->all(), ['status' => ['type' => 'enum', 'values' => self::STATUSES, 'label' => 'Status'], 'note' => ['max' => 255, 'required' => false, 'nullable' => true]]);
        $cur = $this->getOne($u, (int) $id);
        if (!$cur) throw new ApiException(404, 'Delivery not found.');
        if (!in_array($d['status'], self::DFLOW[$cur['status']] ?? [], true)) throw new ApiException(409, 'A delivery that is “' . $cur['status'] . '” cannot be changed to “' . $d['status'] . '”.');
        $note = $d['note'] ?? null;
        DB::transaction(function () use ($d, $cur, $u, $note) {
            Sql::run("UPDATE distributions SET status = ?, delivered_at = IF(? = 'Delivered', NOW(), NULL) WHERE id = ?", [$d['status'], $d['status'], $cur['id']]);
            $this->track((int) $cur['id'], $d['status'], $note, (int) $u['id']);
            $oid = (int) $cur['order_id'];
            $uid = (int) $u['id'];
            if ($d['status'] === 'In Transit') Orders::transition($oid, 'In Transit', $uid, $note ?: 'Out for delivery', true);
            elseif ($d['status'] === 'Delivered') Orders::transition($oid, 'Delivered', $uid, $note ?: 'Delivered to buyer', true);
            elseif ($d['status'] === 'Returned') Orders::transition($oid, 'Cancelled', $uid, $note ?: 'Delivery returned; stock restored', true);
            elseif ($d['status'] === 'Failed') Orders::addHistory($oid, 'In Transit', $note ?: 'Delivery attempt failed', $uid);
        });
        Activity::log($request, 'Delivery status changed', "{$cur['reference']}: {$cur['status']} → {$d['status']}");
        return $this->json(['data' => $this->getOne($u, (int) $cur['id'])]);
    }
}
