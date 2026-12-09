import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authenticateLocalAccount,
  canAccessTab,
  changeOwnLocalPassword,
  createLocalUserAccount,
  deleteLocalUserAccount,
  hashPasswordPBKDF2,
  sanitizeStoredAccounts,
  setupFirstLocalAdmin,
  updateLocalUserAccount,
  verifyPasswordPBKDF2,
} from './authLogic';

test('hashPasswordPBKDF2 and verifyPasswordPBKDF2 verify matching passwords and reject wrong ones', async () => {
  const hash = await hashPasswordPBKDF2('rahasia123', 'aabbccddeeff0011', 5000);
  assert.ok(hash.startsWith('pbkdf2$5000$'));
  assert.equal(await verifyPasswordPBKDF2('rahasia123', 'aabbccddeeff0011', hash), true);
  assert.equal(await verifyPasswordPBKDF2('salah123', 'aabbccddeeff0011', hash), false);
});

test('setupFirstLocalAdmin creates initial admin and locks once an account exists', async () => {
  const first = await setupFirstLocalAdmin([], {
    username: 'Owner',
    fullName: 'Rasyid Ramadhan',
    password: 'password123',
    id: 'USR-1',
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;

  assert.equal(first.user.username, 'owner');
  assert.equal(first.user.role, 'admin');
  assert.notEqual(first.nextAccounts[0].passwordHash, 'password123');

  const second = await setupFirstLocalAdmin(first.nextAccounts, {
    username: 'hacker',
    fullName: 'Hacker',
    password: 'password123',
  });
  assert.equal(second.ok, false);
});

test('full account lifecycle: login, create staff, update role/status, change password, delete protection', async () => {
  const setup = await setupFirstLocalAdmin([], {
    username: 'owner',
    fullName: 'Rasyid Ramadhan',
    password: 'ownerpass1',
    id: 'USR-1',
  });
  assert.equal(setup.ok, true);
  if (!setup.ok) return;

  let accounts = setup.nextAccounts;
  const owner = setup.user;

  // Successful and failed authentication
  const badLogin = await authenticateLocalAccount(accounts, 'owner', 'wrongpass');
  assert.equal(badLogin.ok, false);

  const okLogin = await authenticateLocalAccount(accounts, 'OWNER', 'ownerpass1');
  assert.equal(okLogin.ok, true);

  // Create kasir account
  const created = await createLocalUserAccount(accounts, owner, {
    username: 'kasir1',
    fullName: 'Siti Kasir',
    role: 'kasir',
    password: 'kasirpass1',
    id: 'USR-2',
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  accounts = created.nextAccounts;

  // Non-admin cannot create accounts
  const forbiddenCreate = await createLocalUserAccount(accounts, created.user, {
    username: 'kasir2',
    fullName: 'Budi',
    role: 'kasir',
    password: 'kasirpass2',
  });
  assert.equal(forbiddenCreate.ok, false);

  // Deactivate kasir -> login rejected
  const deactivated = await updateLocalUserAccount(accounts, owner, {
    targetId: 'USR-2',
    active: false,
  });
  assert.equal(deactivated.ok, true);
  if (!deactivated.ok) return;
  accounts = deactivated.nextAccounts;

  const inactiveLogin = await authenticateLocalAccount(accounts, 'kasir1', 'kasirpass1');
  assert.equal(inactiveLogin.ok, false);

  // Cannot deactivate last active admin
  const selfDeactivate = await updateLocalUserAccount(accounts, owner, {
    targetId: 'USR-1',
    active: false,
  });
  assert.equal(selfDeactivate.ok, false);

  // Owner changes own password
  const pwdChange = await changeOwnLocalPassword(accounts, owner, {
    currentPassword: 'ownerpass1',
    newPassword: 'ownerpass2',
  });
  assert.equal(pwdChange.ok, true);
  if (!pwdChange.ok) return;
  accounts = pwdChange.nextAccounts;

  const oldPwdLogin = await authenticateLocalAccount(accounts, 'owner', 'ownerpass1');
  assert.equal(oldPwdLogin.ok, false);
  const newPwdLogin = await authenticateLocalAccount(accounts, 'owner', 'ownerpass2');
  assert.equal(newPwdLogin.ok, true);

  // Cannot delete self, can delete staff
  const selfDelete = deleteLocalUserAccount(accounts, owner, 'USR-1');
  assert.equal(selfDelete.ok, false);
  const staffDelete = deleteLocalUserAccount(accounts, owner, 'USR-2');
  assert.equal(staffDelete.ok, true);
});

test('canAccessTab enforces role-based tab boundaries cleanly', () => {
  assert.equal(canAccessTab('admin', 'cashflow'), true);
  assert.equal(canAccessTab('admin', 'accounts'), true);
  assert.equal(canAccessTab('kasir', 'pos'), true);
  assert.equal(canAccessTab('kasir', 'preorder'), true);
  assert.equal(canAccessTab('kasir', 'customers'), true);
  assert.equal(canAccessTab('kasir', 'cashflow'), false);
  assert.equal(canAccessTab('kasir', 'backup'), false);
  assert.equal(canAccessTab('produksi', 'production'), true);
  assert.equal(canAccessTab('produksi', 'ingredients'), true);
  assert.equal(canAccessTab('produksi', 'customers'), false);
  assert.equal(canAccessTab('produksi', 'pos'), false);
});

test('sanitizeStoredAccounts filters invalid records and deduplicates usernames', () => {
  const sanitized = sanitizeStoredAccounts([
    { id: '1', username: 'Owner', fullName: 'Owner', role: 'admin', salt: 's1', passwordHash: 'h1' },
    { id: '2', username: 'owner', fullName: 'Duplicate', role: 'kasir', salt: 's2', passwordHash: 'h2' },
    { id: '3', username: 'bad user!', fullName: 'Bad', role: 'kasir', salt: 's3', passwordHash: 'h3' },
    { id: '4', username: 'kasir_a', fullName: 'Kasir A', role: 'kasir', salt: 's4', passwordHash: 'h4' },
  ]);
  assert.equal(sanitized.length, 2);
  assert.equal(sanitized[0].username, 'owner');
  assert.equal(sanitized[1].username, 'kasir_a');
});
