<?php

namespace App\Support;

/** Product image uploads: JPG/PNG/WEBP only, real file-signature check, 3 MB limit, random names. */
class Img
{
    const MAX = 3 * 1024 * 1024;

    public static function dir(): string
    {
        return public_path('uploads/products');
    }

    /** Validates the optional 'image' upload. Returns the uploaded file (or null). Nothing is written yet. */
    public static function check($request)
    {
        $file = $request->file('image');
        if (!$file) return null;
        if (!$file->isValid()) {
            if (in_array($file->getError(), [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
                throw new ApiException(422, 'Image is too large. Maximum size is 3 MB.', ['image' => 'Image must be 3 MB or smaller.']);
            }
            throw new ApiException(400, 'Upload failed. Please try a different image.');
        }
        if ($file->getSize() > self::MAX) {
            throw new ApiException(422, 'Image is too large. Maximum size is 3 MB.', ['image' => 'Image must be 3 MB or smaller.']);
        }
        if (!self::ext($file->getRealPath())) {
            throw new ApiException(422, 'Only JPG, PNG or WEBP images are allowed.', ['image' => 'Only JPG, PNG or WEBP images are allowed.']);
        }
        return $file;
    }

    private static function ext(string $path): ?string
    {
        $b = file_get_contents($path, false, null, 0, 12);
        if ($b === false || strlen($b) < 12) return null;
        if (substr($b, 0, 3) === "\xFF\xD8\xFF") return 'jpg';
        if (substr($b, 0, 8) === "\x89PNG\r\n\x1A\n") return 'png';
        if (substr($b, 0, 4) === 'RIFF' && substr($b, 8, 4) === 'WEBP') return 'webp';
        return null;
    }

    /** Stores a checked file under public/uploads/products and returns its public path. */
    public static function store($file): string
    {
        if (!is_dir(self::dir())) mkdir(self::dir(), 0775, true);
        $name = bin2hex(random_bytes(16)) . '.' . self::ext($file->getRealPath());
        $file->move(self::dir(), $name);
        return '/uploads/products/' . $name;
    }

    public static function remove(?string $publicPath): void
    {
        if (!$publicPath || strpos($publicPath, '/uploads/products/') !== 0) return;
        @unlink(self::dir() . DIRECTORY_SEPARATOR . basename($publicPath));
    }
}
