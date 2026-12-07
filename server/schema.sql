-- Hafezon database schema (PostgreSQL). Safe to run more than once.
create extension if not exists pgcrypto;

create table if not exists users (
  id            uuid primary key default gen_random_uuid(),
  username      text not null unique,          -- lowercase, [a-z0-9_]{3,20} (migrated users may differ)
  password_hash text not null,                 -- bcrypt
  created_at    timestamptz not null default now()
);

-- One JSON blob per user per feature: quran, ramadan, daily_muslim, pomodoro
create table if not exists user_data (
  user_id     uuid not null references users(id) on delete cascade,
  feature     text not null,
  data        jsonb not null default '{}',
  updated_at  timestamptz not null default now(),
  primary key (user_id, feature)
);
