import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const baca = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('assetlinks.json cocok dengan APK, supaya bilah alamat tersembunyi', () => {
  const [{ relation, target }] = JSON.parse(baca('.well-known/assetlinks.json'));
  assert.deepEqual(relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(target.package_name, baca('android/app/build.gradle').match(/applicationId '([^']+)'/)[1]);
  assert.match(target.sha256_cert_fingerprints[0], /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});
test('APK meneruskan notifikasi web atas nama Cashlog', () => {
  const m = baca('android/app/src/main/AndroidManifest.xml');
  assert.match(m, /uses-permission android:name="android\.permission\.POST_NOTIFICATIONS"/);
  for (const a of ['FocusActivity', 'NotificationPermissionRequestActivity']) assert.ok(m.includes('<activity android:name="com.google.androidbrowserhelper.trusted.' + a + '"'), a);
  assert.match(m, /trusted\.DelegationService" android:exported="true"[^]*SMALL_ICON" android:resource="@drawable\/ikon_notif"[^]*TRUSTED_WEB_ACTIVITY_SERVICE/);
  assert.ok(baca('android/app/src/main/res/drawable/ikon_notif.xml').startsWith('<vector'));
});
