import {index,sqliteTable,text,integer} from 'drizzle-orm/sqlite-core';
export const projects=sqliteTable('projects',{id:text('id').primaryKey(),userId:text('user_id').notNull(),data:text('data').notNull(),updatedAt:text('updated_at').notNull()});
export const settings=sqliteTable('settings',{id:text('id').primaryKey(),data:text('data').notNull()});
export const assets=sqliteTable('assets',{id:text('id').primaryKey(),userId:text('user_id').notNull(),projectId:text('project_id'),name:text('name').notNull(),type:text('type').notNull(),size:integer('size').notNull()});
export const reservations=sqliteTable('reservations',{id:text('id').primaryKey(),projectId:text('project_id').notNull(),start:text('start').notNull(),end:text('end').notNull(),city:text('city').notNull(),status:text('status').notNull()});
export const paymentEvents=sqliteTable('payment_events',{id:text('id').primaryKey()});

export const authUsers = sqliteTable('auth_users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  role: text('role', {enum: ['artist', 'client']}).notNull(),
  password: text('password'),
  passwordRevision: integer('password_revision').notNull().default(0),
});

export const authSessions = sqliteTable('auth_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id').notNull().references(() => authUsers.id, {onDelete: 'cascade'}),
  passwordRevision: integer('password_revision').notNull(),
  expiresAt: integer('expires_at').notNull(),
}, table => [index('auth_sessions_expiry').on(table.expiresAt)]);

export const authChallenges = sqliteTable('auth_challenges', {
  id: text('id').primaryKey(),
  email: text('email').notNull(),
  purpose: text('purpose', {enum: ['client', 'recovery']}).notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: integer('expires_at').notNull(),
}, table => [index('auth_challenges_expiry').on(table.expiresAt)]);

export const authThrottle = sqliteTable('auth_throttle', {
  key: text('key').primaryKey(),
  expiresAt: integer('expires_at').notNull(),
  attempts: integer('attempts').notNull(),
}, table => [index('auth_throttle_expiry').on(table.expiresAt)]);
