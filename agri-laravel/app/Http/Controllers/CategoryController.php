<?php

namespace App\Http\Controllers;

use App\Support\ApiException;
use App\Support\Activity;
use App\Support\Responds;
use App\Support\Sql;
use App\Support\V;
use Illuminate\Http\Request;

class CategoryController extends Controller
{
    use Responds;

    private function rules(): array
    {
        return ['name' => ['label' => 'Category name', 'min' => 2, 'max' => 80], 'description' => ['max' => 255, 'required' => false, 'nullable' => true]];
    }

    public function list(Request $request)
    {
        return $this->json(['data' => Sql::rows('SELECT c.id, c.name, c.description, COUNT(p.id) AS products FROM categories c LEFT JOIN products p ON p.category_id = c.id GROUP BY c.id, c.name, c.description ORDER BY c.name')]);
    }

    public function create(Request $request)
    {
        $d = V::validate($request->all(), $this->rules());
        if (Sql::one('SELECT id FROM categories WHERE name = ?', [$d['name']])) {
            throw new ApiException(422, 'Please correct the highlighted fields.', ['name' => 'That category already exists.']);
        }
        $id = Sql::insert('INSERT INTO categories (name, description) VALUES (?,?)', [$d['name'], $d['description'] ?? null]);
        Activity::log($request, 'Category created', $d['name']);
        return $this->json(['data' => ['id' => $id, 'name' => $d['name'], 'description' => $d['description'] ?? null]], 201);
    }

    public function update(Request $request, $id)
    {
        $id = (int) $id;
        $d = V::validate($request->all(), $this->rules());
        if (Sql::one('SELECT id FROM categories WHERE name = ? AND id <> ?', [$d['name'], $id])) {
            throw new ApiException(422, 'Please correct the highlighted fields.', ['name' => 'That category already exists.']);
        }
        if (!Sql::one('SELECT id FROM categories WHERE id = ?', [$id])) throw new ApiException(404, 'Category not found.');
        Sql::run('UPDATE categories SET name=?, description=? WHERE id=?', [$d['name'], $d['description'] ?? null, $id]);
        Activity::log($request, 'Category updated', $d['name']);
        return $this->json(['message' => 'Category updated.']);
    }

    public function remove(Request $request, $id)
    {
        $c = Sql::one('SELECT name, (SELECT COUNT(*) FROM products WHERE category_id = categories.id) AS n FROM categories WHERE id = ?', [(int) $id]);
        if (!$c) throw new ApiException(404, 'Category not found.');
        if ($c['n'] > 0) throw new ApiException(409, "“{$c['name']}” is used by {$c['n']} product(s). Move or remove those products first.");
        Sql::run('DELETE FROM categories WHERE id = ?', [(int) $id]);
        Activity::log($request, 'Category deleted', $c['name']);
        return $this->json(['message' => 'Category deleted.']);
    }
}
