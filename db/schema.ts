import {sqliteTable,text,integer} from 'drizzle-orm/sqlite-core';
export const projects=sqliteTable('projects',{id:text('id').primaryKey(),userId:text('user_id').notNull(),data:text('data').notNull(),updatedAt:text('updated_at').notNull()});
export const settings=sqliteTable('settings',{id:text('id').primaryKey(),data:text('data').notNull()});
export const assets=sqliteTable('assets',{id:text('id').primaryKey(),userId:text('user_id').notNull(),projectId:text('project_id'),name:text('name').notNull(),type:text('type').notNull(),size:integer('size').notNull()});
export const reservations=sqliteTable('reservations',{id:text('id').primaryKey(),projectId:text('project_id').notNull(),start:text('start').notNull(),end:text('end').notNull(),city:text('city').notNull(),status:text('status').notNull()});
export const paymentEvents=sqliteTable('payment_events',{id:text('id').primaryKey()});
