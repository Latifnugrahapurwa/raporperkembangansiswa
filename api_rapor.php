<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

$storageDir = __DIR__ . DIRECTORY_SEPARATOR . 'data_rapor';
$dataFile = $storageDir . DIRECTORY_SEPARATOR . 'rapor_state.json';

if (!is_dir($storageDir)) {
    if (!mkdir($storageDir, 0775, true) && !is_dir($storageDir)) {
        http_response_code(500);
        echo json_encode(['ok' => false, 'error' => 'Gagal membuat folder penyimpanan data_rapor.']);
        exit;
    }
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    if (!file_exists($dataFile)) {
        echo json_encode(['ok' => true, 'data' => null, 'updatedAt' => null]);
        exit;
    }
    $raw = file_get_contents($dataFile);
    if ($raw === false) {
        http_response_code(500);
        echo json_encode(['ok' => false, 'error' => 'Gagal membaca file data rapor.']);
        exit;
    }
    $decoded = json_decode($raw, true);
    echo json_encode([
        'ok' => true,
        'data' => $decoded,
        'updatedAt' => date('c', filemtime($dataFile))
    ]);
    exit;
}

if ($method === 'POST') {
    $input = file_get_contents('php://input');
    $payload = json_decode($input, true);
    if (!is_array($payload) || !isset($payload['state']) || !is_array($payload['state'])) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'Format data tidak valid.']);
        exit;
    }

    $stateData = $payload['state'];
    $stateData['_serverSavedAt'] = date('c');

    $fp = fopen($dataFile, 'c+');
    if (!$fp) {
        http_response_code(500);
        echo json_encode(['ok' => false, 'error' => 'Gagal membuka file penyimpanan di server XAMPP.']);
        exit;
    }

    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        http_response_code(500);
        echo json_encode(['ok' => false, 'error' => 'File sedang dipakai proses lain, coba beberapa detik lagi.']);
        exit;
    }

    ftruncate($fp, 0);
    rewind($fp);
    $encoded = json_encode($stateData, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    $written = fwrite($fp, $encoded);
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);

    if ($written === false) {
        http_response_code(500);
        echo json_encode(['ok' => false, 'error' => 'Gagal menulis data ke disk PC.']);
        exit;
    }

    echo json_encode(['ok' => true, 'updatedAt' => date('c')]);
    exit;
}

http_response_code(405);
echo json_encode(['ok' => false, 'error' => 'Metode tidak diizinkan.']);
