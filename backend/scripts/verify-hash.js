import bcrypt from 'bcryptjs';
const [, , hash, plain] = process.argv;
if (!hash || !plain) { console.error('Usage: node verify-hash.js <hash> <password>'); process.exit(1); }
console.log('match:', bcrypt.compareSync(plain, hash));