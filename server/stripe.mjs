import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import Stripe from 'stripe';
import dotenv from 'dotenv';
import { db } from './db.mjs';

dotenv.config();

function encryptionKey() {
  const source = process.env.PLATFORM_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!source) throw new Error('PLATFORM_ENCRYPTION_KEY must be configured before Stripe secrets can be saved');
  return crypto.createHash('sha256').update(source).digest();
}

export function encryptionConfigured() {
  return Boolean(process.env.PLATFORM_ENCRYPTION_KEY);
}

export function generateEncryptionKey() {
  return crypto.randomBytes(32).toString('base64url');
}

export async function persistEncryptionKey(value, { hasStoredSecrets = false } = {}) {
  const key = String(value || '').trim();
  if (key.length < 32) throw new Error('The platform encryption key must be at least 32 characters');
  if (process.env.PLATFORM_ENCRYPTION_KEY && process.env.PLATFORM_ENCRYPTION_KEY !== key) throw new Error('A platform encryption key is already configured. Key rotation must be handled as a separate maintenance operation.');
  if (!process.env.PLATFORM_ENCRYPTION_KEY && hasStoredSecrets) throw new Error('Encrypted provider secrets already exist. Configure the existing platform encryption key instead of replacing it.');
  const envPath = path.resolve('.env');
  let contents = '';
  try { contents = await fs.readFile(envPath, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const lines = contents.split(/\r?\n/).filter((line, index, all) => !(index === all.length - 1 && line === ''));
  const line = `PLATFORM_ENCRYPTION_KEY=${key}`;
  const index = lines.findIndex(item => /^\s*PLATFORM_ENCRYPTION_KEY\s*=/.test(item));
  if (index >= 0) lines[index] = line; else lines.push(line);
  await fs.writeFile(envPath, `${lines.join('\n')}\n`, 'utf8');
  process.env.PLATFORM_ENCRYPTION_KEY = key;
  return true;
}

export function encryptSecret(value) {
  if (!value) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function decryptSecret(value) {
  if (!value) return '';
  try {
    const [ivText, tagText, encryptedText] = String(value).split('.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivText, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export async function stripeConfig() {
  const [rows] = await db().execute('SELECT * FROM platform_integrations WHERE id = 1 LIMIT 1');
  const row = rows[0] || {};
  return {
    enabled: Boolean(row.stripe_enabled),
    mode: row.stripe_mode || 'test',
    publishableKey: row.stripe_publishable_key || process.env.STRIPE_PUBLISHABLE_KEY || '',
    secretKey: decryptSecret(row.stripe_secret_ciphertext) || process.env.STRIPE_SECRET_KEY || '',
    webhookSecret: decryptSecret(row.stripe_webhook_ciphertext) || process.env.STRIPE_WEBHOOK_SECRET || '',
    updatedAt: row.updated_at || null,
    hasSecretKey: Boolean(row.stripe_secret_ciphertext || process.env.STRIPE_SECRET_KEY),
    hasWebhookSecret: Boolean(row.stripe_webhook_ciphertext || process.env.STRIPE_WEBHOOK_SECRET),
  };
}

export async function stripeClient() {
  const config = await stripeConfig();
  if (!config.enabled || !config.secretKey) return { client: null, config };
  return { client: new Stripe(config.secretKey), config };
}

export async function transcriptionConfig() {
  const [rows] = await db().execute('SELECT * FROM platform_integrations WHERE id = 1 LIMIT 1');
  const row = rows[0] || {};
  return {
    enabled: Boolean(row.transcription_enabled),
    model: row.transcription_model || process.env.OPENAI_TRANSCRIPTION_MODEL || 'gpt-transcribe',
    apiKey: decryptSecret(row.openai_transcription_ciphertext) || process.env.OPENAI_API_KEY || '',
    updatedAt: row.updated_at || null,
    hasApiKey: Boolean(row.openai_transcription_ciphertext || process.env.OPENAI_API_KEY),
  };
}
