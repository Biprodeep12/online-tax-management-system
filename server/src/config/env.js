import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '../..');

dotenv.config({ path: path.resolve(serverRoot, '.env') });
dotenv.config({ path: path.resolve(serverRoot, '../.env') });

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'oitms-dev-jwt-secret-change-in-production',
  docEncryptionKey: process.env.DOC_ENCRYPTION_KEY || 'oitms-dev-32byte-encryption-key!!',
  dbPath: process.env.DB_PATH
    ? path.resolve(serverRoot, process.env.DB_PATH)
    : path.resolve(serverRoot, 'data/oitms.db'),
  uploadDir: process.env.UPLOAD_DIR
    ? path.resolve(serverRoot, process.env.UPLOAD_DIR)
    : path.resolve(serverRoot, 'data/uploads'),
  sessionTimeoutMinutes: Number(process.env.SESSION_TIMEOUT_MINUTES || 15),
  clientDistDir: path.resolve(serverRoot, '../client/dist'),
};
