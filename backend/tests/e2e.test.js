const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const TEST_PORT = 4123;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const TEST_DB_PATH = path.join(__dirname, '..', 'data', 'e2e-test.db');

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64'
);

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
      env: { ...process.env, PORT: String(TEST_PORT), ROOMPOST_DB_PATH: TEST_DB_PATH },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let started = false;
    let stderrBuf = '';
    child.stderr.on('data', (d) => { stderrBuf += d.toString(); });
    const timeout = setTimeout(() => {
      if (!started) {
        child.kill();
        reject(new Error(`Server failed to start within 25s. stderr: ${stderrBuf}`));
      }
    }, 25000);

    const poll = setInterval(async () => {
      try {
        const res = await fetch(`${BASE_URL}/api/health`);
        if (res.ok) {
          started = true;
          clearTimeout(timeout);
          clearInterval(poll);
          resolve(child);
        }
      } catch {
        // wait
      }
    }, 200);

    child.on('exit', (code) => {
      if (!started) {
        clearTimeout(timeout);
        clearInterval(poll);
        reject(new Error(`Server exited early with code ${code}`));
      }
    });
  });
}

async function stopServer(child) {
  return new Promise((resolve) => {
    child.once('exit', () => resolve());
    child.kill();
  });
}

async function api(urlPath, options = {}) {
  const isForm = options.body instanceof FormData;
  const headers = isForm ? {} : { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const res = await fetch(`${BASE_URL}${urlPath}`, { ...options, headers });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, ok: res.ok, data: json, headers: res.headers };
}

async function runTests() {
  // Clean previous test DB
  for (const suffix of ['', '-wal', '-shm']) {
    const f = TEST_DB_PATH + suffix;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }

  let server = await startServer();
  const createdFolderIds = [];

  try {
    console.log('1. Testing Health Endpoint...');
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    console.log('   PASS: Health check OK');

    console.log('2. Testing Image Folder & Multi-Image Upload...');
    const folderRes = await api('/api/images/folders', {
      method: 'POST',
      body: JSON.stringify({ name: 'Studio Q7 Test', room_code: 'P301', description: 'Ban công thoáng' }),
    });
    assert.equal(folderRes.status, 201);
    const folderId = folderRes.data.folder.id;
    createdFolderIds.push(folderId);

    const imgForm = new FormData();
    imgForm.append('images', new Blob([TINY_PNG], { type: 'image/png' }), 'phong-1.png');
    imgForm.append('images', new Blob([TINY_PNG], { type: 'image/png' }), 'phong-2.png');
    imgForm.append('images', new Blob([TINY_PNG], { type: 'image/png' }), 'phong-3.png');

    const uploadRes = await api(`/api/images/folders/${folderId}/upload`, { method: 'POST', body: imgForm });
    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.data.images.length, 3);

    // Rename & Reorder
    const imgIds = uploadRes.data.images.map((i) => i.id);
    const renameRes = await api(`/api/images/${imgIds[0]}`, {
      method: 'PATCH',
      body: JSON.stringify({ display_name: 'Anh bia studio' }),
    });
    assert.equal(renameRes.status, 200);
    assert.equal(renameRes.data.image.display_name, 'Anh bia studio');

    const reorderRes = await api(`/api/images/folders/${folderId}/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ imageIds: [imgIds[2], imgIds[0], imgIds[1]] }),
    });
    assert.equal(reorderRes.status, 200);
    assert.equal(reorderRes.data.images[0].id, imgIds[2]);

    // Verify image served via /uploads
    const serveRes = await fetch(`${BASE_URL}${uploadRes.data.images[0].url}`);
    assert.equal(serveRes.status, 200);
    console.log('   PASS: Multi-image upload, rename, reorder & static serving OK');

    console.log('3. Testing Content Manager (Manual + TXT Import + CSV Import + Verbatim Preservation)...');
    const verbatimBody = 'Cho thuê Studio 35m2\nGiá: 5.500.000đ/tháng\nĐịa chỉ: 123 Nguyễn Thị Thập, Q7\nLiên hệ Zalo: 0901.234.567';
    const contentRes = await api('/api/contents', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Studio Q7 5tr5',
        category: 'Studio',
        body: verbatimBody,
        folder_id: folderId,
      }),
    });
    assert.equal(contentRes.status, 201);
    assert.equal(contentRes.data.content.body, verbatimBody);
    assert.equal(contentRes.data.content.images.length, 3);
    const contentId = contentRes.data.content.id;

    // Import TXT with 2 posts
    const txtForm = new FormData();
    txtForm.append(
      'file',
      new Blob(['Phòng Duplex 6tr2 - Bình Thạnh - 0988111222\n---\nPhòng 1PN 7tr5 - Phú Nhuận - 0988333444'], { type: 'text/plain' }),
      'mau-tin.txt'
    );
    const txtRes = await api('/api/contents/import', { method: 'POST', body: txtForm });
    assert.equal(txtRes.status, 201);
    assert.equal(txtRes.data.imported_count, 2);

    // Import CSV with 2 posts
    const csvForm = new FormData();
    csvForm.append(
      'file',
      new Blob(['title,category,body\n"Tin CSV 1","1PN","Giá 4.8tr - 0912345678"\n"Tin CSV 2","KTX","Giá 1.8tr - 0912345679"'], { type: 'text/csv' }),
      'mau-tin.csv'
    );
    const csvRes = await api('/api/contents/import', { method: 'POST', body: csvForm });
    assert.equal(csvRes.status, 201);
    assert.equal(csvRes.data.imported_count, 2);
    console.log('   PASS: Content creation, TXT & CSV import, verbatim preservation & image matching OK');

    console.log('4. Testing Facebook Groups Bulk Import, Dedup, Filters & Favorites...');
    const bulkRes = await api('/api/groups/bulk', {
      method: 'POST',
      body: JSON.stringify({
        urls_text: [
          'Phòng trọ Quận 7 | https://www.facebook.com/groups/phongtroq7test',
          'https://www.facebook.com/groups/phongtrobinhthanhtest/',
          'https://www.facebook.com/groups/phongtroq7test', // duplicate
          'https://example.com/not-facebook', // invalid
        ].join('\n'),
        area: 'Quận 7',
        room_type: 'Studio',
        target_audience: 'NVVP',
      }),
    });
    assert.equal(bulkRes.status, 201);
    assert.equal(bulkRes.data.added_count, 2);
    assert.equal(bulkRes.data.duplicate_count, 1);
    assert.equal(bulkRes.data.invalid_count, 1);
    const groupIds = bulkRes.data.added.map((g) => g.id);

    const favRes = await api(`/api/groups/${groupIds[0]}/favorite`, { method: 'PATCH' });
    assert.equal(favRes.data.group.is_favorite, 1);
    console.log('   PASS: Groups bulk import, dedup, validation & favorites OK');

    console.log('5. Testing Campaign Creation, Duplicate Group Removal & Image Matching...');
    const campRes = await api('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Chiến dịch kiểm thử Q7',
        content_ids: [contentId],
        group_ids: [groupIds[0], groupIds[1], groupIds[0]], // intentional duplicate
        mode: 'meta_api', // test honest Meta API error handling on groups first
        delay_seconds: 5,
      }),
    });
    assert.equal(campRes.status, 201);
    assert.equal(campRes.data.validation.duplicate_groups_removed, 1);
    assert.equal(campRes.data.items.length, 2);
    assert.equal(campRes.data.items[0].images.length, 3);
    assert.equal(campRes.data.items[0].content_body, verbatimBody);
    const campaignId = campRes.data.campaign.id;
    console.log('   PASS: Campaign created, duplicate removed, content & images matched');

    console.log('6. Testing Posting Engine (Honest Meta Groups API Error + Error Isolation + Assisted-Manual Retry)...');
    await api(`/api/campaigns/${campaignId}/start`, { method: 'POST' });
    // Wait briefly for both items to finish processing Meta API deprecation check
    await new Promise((r) => setTimeout(r, 3500));
    const afterApiRun = await api(`/api/campaigns/${campaignId}`);
    assert.equal(afterApiRun.data.campaign.failed_count, 2);
    assert.equal(afterApiRun.data.campaign.success_count, 0); // NEVER faked success!
    assert.ok(afterApiRun.data.items[0].error_message.includes('22/04/2024'));

    // Retry failed by switching to assisted_manual
    const retryRes = await api(`/api/campaigns/${campaignId}/retry-failed`, {
      method: 'POST',
      body: JSON.stringify({ switch_to_assisted: true }),
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.data.retried, 2);

    const item1 = retryRes.data.items[0];
    const item2 = retryRes.data.items[1];
    assert.equal(item1.status, 'awaiting_user_action');

    // Confirm item 1 as success with real URL, item 2 as pending_approval
    const conf1 = await api(`/api/campaigns/${campaignId}/items/${item1.id}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ outcome: 'success', post_url: 'https://www.facebook.com/groups/phongtroq7test/posts/999999' }),
    });
    assert.equal(conf1.status, 200);
    assert.equal(conf1.data.items[1].status, 'awaiting_user_action');

    const conf2 = await api(`/api/campaigns/${campaignId}/items/${item2.id}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ outcome: 'pending_approval' }),
    });
    assert.equal(conf2.status, 200);
    assert.equal(conf2.data.campaign.status, 'completed');
    assert.equal(conf2.data.campaign.success_count, 1);
    assert.equal(conf2.data.campaign.pending_approval_count, 1);
    console.log('   PASS: Posting queue, honest error isolation, retry & assisted-manual confirmation OK');

    console.log('7. Testing Encrypted Settings & Real Meta Connection Validation...');
    const saveSet = await api('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ meta_app_id: '999888777', meta_access_token: 'invalid_test_token_123456789' }),
    });
    assert.equal(saveSet.status, 200);
    const getSet = await api('/api/settings');
    assert.equal(getSet.data.settings.has_access_token, true);
    assert.ok(!getSet.data.settings.access_token_masked.includes('invalid_test_token_123456789'));

    const testMeta = await api('/api/settings/test-meta', { method: 'POST', body: JSON.stringify({}) });
    assert.equal(testMeta.ok, false); // Invalid token MUST fail honestly
    console.log('   PASS: Encrypted settings & honest Meta API error reporting OK');

    console.log('8. Testing Dashboard Stats & CSV/Excel Export...');
    const dash = await api('/api/history/dashboard');
    assert.equal(dash.data.stats.total_groups, 2);
    assert.equal(dash.data.stats.success_posts, 1);
    assert.equal(dash.data.stats.pending_approval_posts, 1);

    const csvExp = await fetch(`${BASE_URL}/api/history/export?format=csv`);
    assert.equal(csvExp.status, 200);
    const csvText = await csvExp.text();
    assert.ok(csvText.includes('Chiến dịch kiểm thử Q7'));

    const xlsxExp = await fetch(`${BASE_URL}/api/history/export?format=xlsx`);
    assert.equal(xlsxExp.status, 200);
    const xlsxBuf = Buffer.from(await xlsxExp.arrayBuffer());
    assert.ok(xlsxBuf.length > 500);
    console.log('   PASS: Dashboard stats, CSV & Excel (.xlsx) exports OK');

    console.log('9. Testing Full Application Restart & Data Persistence...');
    await stopServer(server);
    server = await startServer();

    const dashAfterRestart = await api('/api/history/dashboard');
    assert.equal(dashAfterRestart.data.stats.total_groups, 2);
    assert.equal(dashAfterRestart.data.stats.total_images, 3);
    assert.equal(dashAfterRestart.data.stats.total_contents, 5);
    assert.equal(dashAfterRestart.data.stats.success_posts, 1);
    assert.equal(dashAfterRestart.data.stats.pending_approval_posts, 1);
    console.log('   PASS: All data persisted 100% after full server restart!');

    console.log('\nALL E2E TESTS PASSED SUCCESSFULLY!');
  } finally {
    await stopServer(server);
    // Cleanup test DB and test uploaded image folder so workspace stays spotless
    for (const suffix of ['', '-wal', '-shm']) {
      const f = TEST_DB_PATH + suffix;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    for (const fid of createdFolderIds) {
      const dir = path.join(__dirname, '..', 'storage', 'images', fid);
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

runTests().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
