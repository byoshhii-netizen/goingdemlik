  const { Pool } = require('pg');
const { hashPassword } = require('./password');

const isRailwayDatabase = Boolean(
  process.env.DATABASE_URL &&
  /(railway\.internal|proxy\.rlwy\.net|railway\.app)/i.test(process.env.DATABASE_URL)
);

const isRemoteDatabase = Boolean(
  process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes('localhost') &&
  !process.env.DATABASE_URL.includes('127.0.0.1')
);

const connectionString = process.env.DATABASE_URL && String(process.env.DATABASE_URL).trim() ? String(process.env.DATABASE_URL).trim() : '';
const pool = connectionString ? new Pool({
  connectionString,
  max: Number(process.env.PGPOOL_MAX || 10),
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
  ssl: isRailwayDatabase
    ? { rejectUnauthorized: false }
    : isRemoteDatabase
      ? { rejectUnauthorized: true }
      : false,
}) : null;

async function query(text, params = []) {
  if (!pool) {
    return { rows: [], rowCount: 0, command: text };
  }
  const client = await pool.connect();
  try {
    return await client.query(text, params);
  } finally {
    client.release();
  }
}

async function initDb() {
  if (!pool) {
    console.log('CigCig local demo mode: database disabled, app will run without PostgreSQL.');
    return true;
  }
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      two_factor_method TEXT NOT NULL DEFAULT 'none',
      two_factor_question TEXT DEFAULT '',
      two_factor_answer_hash TEXT DEFAULT '',
      email_verified INTEGER NOT NULL DEFAULT 1,
      avatar TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      links TEXT DEFAULT '[]',
      level_id INTEGER DEFAULT 1,
      show_level_badge INTEGER DEFAULT 1,
      show_level_progress INTEGER DEFAULT 1,
      show_level_color INTEGER DEFAULT 1,
      is_vip INTEGER DEFAULT 0,
      is_plus INTEGER DEFAULT 0,
      is_red_verified INTEGER NOT NULL DEFAULT 0,
      red_verified_at TIMESTAMP,
      name_color TEXT DEFAULT '',
      banned INTEGER DEFAULT 0,
      ban_type TEXT DEFAULT '',
      banned_ip TEXT DEFAULT '',
      ip TEXT DEFAULT '',
      kvkk_accepted INTEGER DEFAULT 0,
      forum_count INTEGER DEFAULT 0,
      book_count INTEGER DEFAULT 0,
      comment_count INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      last_active TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS banned INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_private INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS show_in_suggestions INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS dm_message_permission TEXT NOT NULL DEFAULT 'everyone';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_method TEXT NOT NULL DEFAULT 'none';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_question TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_answer_hash TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_token_hash TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_expires_at TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_required INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_expires_at TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS show_level_progress INTEGER DEFAULT 1;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_red_verified INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS red_verified_at TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS tag_permission TEXT DEFAULT 'everyone';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS homepage_sections TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_visibility TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_removed INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_background_url TEXT NOT NULL DEFAULT '';
    UPDATE users SET tag_permission='everyone' WHERE tag_permission IS NULL OR tag_permission='';

    CREATE TABLE IF NOT EXISTS red_verification_events (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action TEXT NOT NULL CHECK (action IN ('granted','revoked')),
      performed_by TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_red_verification_events_user
      ON red_verification_events(user_id, created_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS user_presence_sessions (   
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      client_id TEXT NOT NULL,
      last_heartbeat TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, client_id)
    );
    CREATE INDEX IF NOT EXISTS idx_user_presence_sessions_user_heartbeat
      ON user_presence_sessions(user_id, last_heartbeat DESC);

    CREATE TABLE IF NOT EXISTS follows (
      id BIGSERIAL PRIMARY KEY,
      follower_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'accepted',
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(follower_id, following_id),
      CHECK (follower_id <> following_id)
    );
    
    CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id);
    CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id);

    CREATE TABLE IF NOT EXISTS close_friends (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      friend_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, friend_id),
      CHECK (user_id <> friend_id)
    );

    CREATE TABLE IF NOT EXISTS stories (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      public_id TEXT UNIQUE,
      media_url TEXT NOT NULL,
      media_type TEXT NOT NULL DEFAULT 'image',
      caption TEXT DEFAULT '',
      song_id BIGINT,
      song_start_seconds INTEGER DEFAULT 0,
      duration_hours INTEGER NOT NULL DEFAULT 24,
      is_suspended INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      expires_at TIMESTAMP NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
    );
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS song_id BIGINT;
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS song_start_seconds INTEGER DEFAULT 0;
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS media_filter TEXT NOT NULL DEFAULT 'none';
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS duration_hours INTEGER NOT NULL DEFAULT 24;
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS public_id TEXT;
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS is_suspended INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS is_permanent INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS close_friends_only INTEGER NOT NULL DEFAULT 0;
    UPDATE stories SET public_id='h' || substr(md5(random()::text || id::text), 1, 10) WHERE public_id IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_stories_public_id ON stories(public_id);
    CREATE INDEX IF NOT EXISTS idx_stories_active ON stories(expires_at, user_id);

    CREATE TABLE IF NOT EXISTS story_views (
      id BIGSERIAL PRIMARY KEY,
      story_id BIGINT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      viewer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      view_count INTEGER NOT NULL DEFAULT 1,
      viewed_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(story_id, viewer_id)
    );
    ALTER TABLE story_views ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 1;

    -- Tüm medya görüntülemeleri: kullanıcı veya misafir, IP ve saat bazında.
    -- Her oynatma/görüntüleme ayrı satırdır; admin paneli saatlik toplamı buradan hesaplar.
    CREATE TABLE IF NOT EXISTS content_view_events (
      id BIGSERIAL PRIMARY KEY,
      content_type TEXT NOT NULL CHECK (content_type IN ('song','photo','story','reals','video')),
      content_id BIGINT NOT NULL,
      user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT DEFAULT '',
      viewed_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_content_view_events_lookup
      ON content_view_events(content_type, content_id, viewed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_content_view_events_user_time
      ON content_view_events(user_id, viewed_at DESC);
    ALTER TABLE content_view_events DROP CONSTRAINT IF EXISTS content_view_events_content_type_check;
    ALTER TABLE content_view_events ADD CONSTRAINT content_view_events_content_type_check
      CHECK (content_type IN ('song','photo','story','reals','video'));

    CREATE TABLE IF NOT EXISTS story_likes (
      id BIGSERIAL PRIMARY KEY,
      story_id BIGINT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(story_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS story_replies (
      id BIGSERIAL PRIMARY KEY,
      story_id BIGINT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id BIGINT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      expires_at TIMESTAMP NOT NULL DEFAULT (NOW() + INTERVAL '30 days')
    );
    CREATE TABLE IF NOT EXISTS user_access_signals (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      signal_type TEXT NOT NULL,
      signal_hash TEXT NOT NULL,
      last_seen_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, signal_type, signal_hash)
    );
    CREATE TABLE IF NOT EXISTS ultra_ban_signals (
      target_user_id BIGINT NOT NULL,
      signal_type TEXT NOT NULL,
      signal_hash TEXT NOT NULL,
      created_by BIGINT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      revoked_at TIMESTAMP,
      PRIMARY KEY (target_user_id, signal_type, signal_hash)
    );
    CREATE INDEX IF NOT EXISTS idx_ultra_ban_signals_active_hash
      ON ultra_ban_signals(signal_type, signal_hash) WHERE is_active=1;
    CREATE TABLE IF NOT EXISTS auth_challenges (
      id BIGSERIAL PRIMARY KEY,
      challenge_hash TEXT UNIQUE NOT NULL,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      purpose TEXT NOT NULL DEFAULT 'login',
      method TEXT NOT NULL,
      code_hash TEXT DEFAULT '',
      target_value TEXT DEFAULT '',
      expires_at TIMESTAMP NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE auth_challenges ADD COLUMN IF NOT EXISTS target_value TEXT DEFAULT '';
    CREATE INDEX IF NOT EXISTS idx_auth_challenges_expiry ON auth_challenges(expires_at);
    CREATE TABLE IF NOT EXISTS invite_codes (
      id BIGSERIAL PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      deleted_at TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS invite_registrations (
      id BIGSERIAL PRIMARY KEY,
      invite_code_id BIGINT REFERENCES invite_codes(id) ON DELETE SET NULL,
      invite_code TEXT NOT NULL,
      user_id BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      username TEXT NOT NULL,
      registration_ip TEXT NOT NULL DEFAULT '',
      registered_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_invite_registrations_code_time
      ON invite_registrations(invite_code_id, registered_at DESC);
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP;
    UPDATE sessions SET expires_at=created_at + INTERVAL '30 days' WHERE expires_at IS NULL;
    ALTER TABLE sessions ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '30 days');
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token TEXT PRIMARY KEY,
      expires_at TIMESTAMP NOT NULL DEFAULT (NOW() + INTERVAL '8 hours')
    );
    CREATE TABLE IF NOT EXISTS admin_user_sessions (
      token TEXT PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMP NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
    );
    CREATE TABLE IF NOT EXISTS user_reports (
      id BIGSERIAL PRIMARY KEY,
      reporter_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_user_reports_status_created
      ON user_reports(status, created_at DESC);
    CREATE TABLE IF NOT EXISTS admin_warnings (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      audience_type TEXT NOT NULL DEFAULT 'everyone',
      audience_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      max_displays INTEGER NOT NULL DEFAULT 1,
      new_users_only INTEGER NOT NULL DEFAULT 0,
      followup_warning_id BIGINT REFERENCES admin_warnings(id) ON DELETE SET NULL,
      priority_order INTEGER NOT NULL DEFAULT 1000,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    ALTER TABLE admin_warnings ADD COLUMN IF NOT EXISTS priority_order INTEGER NOT NULL DEFAULT 1000;
    CREATE TABLE IF NOT EXISTS user_warning_views (
      warning_id BIGINT NOT NULL REFERENCES admin_warnings(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      view_count INTEGER NOT NULL DEFAULT 0,
      last_seen_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (warning_id,user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_admin_warnings_active_created
      ON admin_warnings(is_active,is_deleted,created_at);
    CREATE INDEX IF NOT EXISTS idx_admin_warnings_priority
      ON admin_warnings(is_active,is_deleted,priority_order,created_at);
    CREATE TABLE IF NOT EXISTS vmb_admin_sessions (
      token TEXT PRIMARY KEY,
      username TEXT NOT NULL DEFAULT 'Cambaz',
      created_at TIMESTAMP DEFAULT NOW(),
      expires_at TIMESTAMP NOT NULL DEFAULT (NOW() + INTERVAL '12 hours')
    );

    CREATE TABLE IF NOT EXISTS levels (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      icon TEXT DEFAULT 'fas fa-star',
      color TEXT DEFAULT '#dc2626',
      min_forums INTEGER DEFAULT 0,
      min_books INTEGER DEFAULT 0,
      min_comments INTEGER DEFAULT 0,
      min_book_pages INTEGER DEFAULT 0,
      require_any INTEGER DEFAULT 0,
      order_num INTEGER DEFAULT 0,
      daily_forums INTEGER DEFAULT -1,
      daily_books INTEGER DEFAULT -1,
      daily_book_pages INTEGER DEFAULT -1,
      daily_forums_vip INTEGER DEFAULT -1,
      daily_books_vip INTEGER DEFAULT -1,
      daily_book_pages_vip INTEGER DEFAULT -1,
      daily_forums_plus INTEGER DEFAULT -1,
      daily_books_plus INTEGER DEFAULT -1,
      daily_book_pages_plus INTEGER DEFAULT -1
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
    ALTER TABLE settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();
    INSERT INTO settings (key, value) VALUES
      ('route_protection_enabled', '0'),
      ('protected_routes', '["/admin","/yonetim","/yonetici","/yonet"]'),
      ('route_redirect', '/'),
      ('vmb_group_url', '/grup/vmb'),
      ('vmb_intro', 'Vecd ile Müdafaa Birliği: güven, dayanışma ve sorumluluk etrafında bir araya gelen özel topluluk.'),
      ('vmb_founder', 'VMB Kurucusu'),
      ('vmb_image_url', '/vmb-emblem.svg'),
      ('vmb_files', '[]'),
      ('photo_song_clip_seconds', '30'),
      ('book_page_char_limit', '1800'),
      ('book_page_image_weight', '600'),
      ('book_line_height', '1.85'),
      ('book_letter_spacing', '0')
    ON CONFLICT (key) DO NOTHING;
    DELETE FROM settings WHERE key='auth_required';
    UPDATE settings SET value='#121212' WHERE key='background_color' AND value='#2596be';

    -- VMB dosya kütüphanesi: eski vmb_files ayarı geriye dönük olarak korunur.
    CREATE TABLE IF NOT EXISTS vmb_files (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      slug TEXT UNIQUE NOT NULL,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE vmb_files ADD COLUMN IF NOT EXISTS is_hidden INTEGER NOT NULL DEFAULT 0;

    CREATE TABLE IF NOT EXISTS vmb_folders (
      id BIGSERIAL PRIMARY KEY,
      file_id BIGINT NOT NULL REFERENCES vmb_files(id) ON DELETE CASCADE,
      parent_id BIGINT REFERENCES vmb_folders(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_hidden INTEGER NOT NULL DEFAULT 0,
      order_num INTEGER DEFAULT 0,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
    -- Tablo önceki bir sürümde oluşturulduysa CREATE TABLE IF NOT EXISTS
    -- mevcut tabloya yeni kolon eklemez.
    ALTER TABLE vmb_folders ADD COLUMN IF NOT EXISTS parent_id BIGINT;
    ALTER TABLE vmb_folders ADD COLUMN IF NOT EXISTS is_hidden INTEGER NOT NULL DEFAULT 0;
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname='vmb_folders_parent_id_fkey'
          AND conrelid='vmb_folders'::regclass
      ) THEN
        ALTER TABLE vmb_folders
          ADD CONSTRAINT vmb_folders_parent_id_fkey
          FOREIGN KEY (parent_id) REFERENCES vmb_folders(id) ON DELETE CASCADE;
      END IF;
    END $$;
    CREATE INDEX IF NOT EXISTS idx_vmb_folders_file_parent ON vmb_folders(file_id, parent_id, order_num);

    CREATE TABLE IF NOT EXISTS vmb_pages (
      id BIGSERIAL PRIMARY KEY,
      folder_id BIGINT NOT NULL REFERENCES vmb_folders(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      page_num INTEGER DEFAULT 1,
      slug TEXT UNIQUE NOT NULL,
      image_url TEXT DEFAULT '',
      is_hidden INTEGER NOT NULL DEFAULT 0,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
    -- Eski vmb_pages tablosu varsa yeni kolonları mevcut tabloya da ekle.
    ALTER TABLE vmb_pages ADD COLUMN IF NOT EXISTS page_num INTEGER DEFAULT 1;
    ALTER TABLE vmb_pages ADD COLUMN IF NOT EXISTS image_url TEXT DEFAULT '';
    ALTER TABLE vmb_pages ADD COLUMN IF NOT EXISTS is_hidden INTEGER NOT NULL DEFAULT 0;
    CREATE INDEX IF NOT EXISTS idx_vmb_pages_folder_order ON vmb_pages(folder_id, page_num);

    CREATE TABLE IF NOT EXISTS vmb_assets (
      id BIGSERIAL PRIMARY KEY,
      folder_id BIGINT NOT NULL REFERENCES vmb_folders(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      mime_type TEXT DEFAULT '',
      size_bytes BIGINT DEFAULT 0,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_vmb_assets_folder ON vmb_assets(folder_id, created_at);

    -- VMB üyelerinin hangi dosya, klasör ve belgeye ne zaman girdiğini tutar.
    -- Her ziyaret ayrı satırdır; panel son aktiviteyi ve toplam okumayı buradan hesaplar.
    CREATE TABLE IF NOT EXISTS vmb_activity (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      activity_type TEXT NOT NULL CHECK (activity_type IN ('file','folder','page','asset')),
      file_id BIGINT REFERENCES vmb_files(id) ON DELETE CASCADE,
      folder_id BIGINT REFERENCES vmb_folders(id) ON DELETE CASCADE,
      page_id BIGINT REFERENCES vmb_pages(id) ON DELETE CASCADE,
      detail TEXT DEFAULT '',
      viewed_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_vmb_activity_user_time ON vmb_activity(user_id, viewed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_vmb_activity_file_time ON vmb_activity(file_id, viewed_at DESC);

    CREATE TABLE IF NOT EXISTS forums (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      banner_image TEXT DEFAULT '',
      slug TEXT UNIQUE,
      allow_comments INTEGER DEFAULT 1,
      custom_tags TEXT DEFAULT '',
      views INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS forum_views (
      id BIGSERIAL PRIMARY KEY,
      forum_id BIGINT,
      ip TEXT,
      view_count INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS forum_likes (
      id BIGSERIAL PRIMARY KEY,
      forum_id BIGINT,
      user_id BIGINT,
      UNIQUE(forum_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS forum_comments (
      id BIGSERIAL PRIMARY KEY,
      forum_id BIGINT,
      user_id BIGINT,
      parent_comment_id BIGINT,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(forum_id) REFERENCES forums(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY(parent_comment_id) REFERENCES forum_comments(id) ON DELETE CASCADE
    );
    ALTER TABLE forum_comments ADD COLUMN IF NOT EXISTS parent_comment_id BIGINT;
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname='forum_comments_parent_comment_id_fkey'
          AND conrelid='forum_comments'::regclass
      ) THEN
        ALTER TABLE forum_comments
          ADD CONSTRAINT forum_comments_parent_comment_id_fkey
          FOREIGN KEY(parent_comment_id) REFERENCES forum_comments(id) ON DELETE CASCADE;
      END IF;
    END $$;
    CREATE INDEX IF NOT EXISTS idx_forum_comments_parent ON forum_comments(forum_id, parent_comment_id, created_at);

    CREATE TABLE IF NOT EXISTS forum_comment_likes (
      id BIGSERIAL PRIMARY KEY,
      comment_id BIGINT,
      user_id BIGINT,
      UNIQUE(comment_id, user_id),
      FOREIGN KEY(comment_id) REFERENCES forum_comments(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS journalists (
      user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      assigned_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      assigned_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS newspapers (
      id BIGSERIAL PRIMARY KEY,
      journalist_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      newspaper_name TEXT NOT NULL,
      newspaper_date DATE NOT NULL,
      image_url TEXT NOT NULL,
      journalist_since TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      share_count INTEGER NOT NULL DEFAULT 0
    );
    ALTER TABLE newspapers ADD COLUMN IF NOT EXISTS journalist_since TIMESTAMP;
    ALTER TABLE newspapers ADD COLUMN IF NOT EXISTS issue_number BIGINT;
    CREATE SEQUENCE IF NOT EXISTS newspaper_issue_number_seq;
    WITH numbered AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY created_at ASC, id ASC) AS issue_number
      FROM newspapers
      WHERE issue_number IS NULL
    )
    UPDATE newspapers n
    SET issue_number = numbered.issue_number
    FROM numbered
    WHERE n.id = numbered.id;
    SELECT setval(
      'newspaper_issue_number_seq',
      GREATEST(COALESCE((SELECT MAX(issue_number) FROM newspapers), 1), 1),
      COALESCE((SELECT MAX(issue_number) FROM newspapers), 0) > 0
    );
    ALTER TABLE newspapers ALTER COLUMN issue_number SET DEFAULT nextval('newspaper_issue_number_seq');
    CREATE UNIQUE INDEX IF NOT EXISTS idx_newspapers_issue_number ON newspapers(issue_number);
    CREATE INDEX IF NOT EXISTS idx_newspapers_date ON newspapers(newspaper_date DESC, created_at DESC);
    CREATE TABLE IF NOT EXISTS newspaper_likes (
      id BIGSERIAL PRIMARY KEY,
      newspaper_id BIGINT NOT NULL REFERENCES newspapers(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE(newspaper_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS newspaper_comments (
      id BIGSERIAL PRIMARY KEY,
      newspaper_id BIGINT NOT NULL REFERENCES newspapers(id) ON DELETE CASCADE,
      user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      parent_comment_id BIGINT REFERENCES newspaper_comments(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    ALTER TABLE newspaper_comments ADD COLUMN IF NOT EXISTS parent_comment_id BIGINT REFERENCES newspaper_comments(id) ON DELETE CASCADE;
    CREATE INDEX IF NOT EXISTS idx_newspaper_comments_issue ON newspaper_comments(newspaper_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_newspaper_comments_parent ON newspaper_comments(parent_comment_id);
    CREATE TABLE IF NOT EXISTS newspaper_comment_likes (
      id BIGSERIAL PRIMARY KEY,
      comment_id BIGINT NOT NULL REFERENCES newspaper_comments(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE(comment_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS poems (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      slug TEXT UNIQUE,
      is_hidden INTEGER DEFAULT 0,
      views INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    ALTER TABLE poems ADD COLUMN IF NOT EXISTS is_hidden INTEGER DEFAULT 0;
    ALTER TABLE poems ADD COLUMN IF NOT EXISTS views INTEGER DEFAULT 0;
    ALTER TABLE poems ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

    CREATE TABLE IF NOT EXISTS poem_likes (
      id BIGSERIAL PRIMARY KEY,
      poem_id BIGINT,
      user_id BIGINT,
      UNIQUE(poem_id, user_id),
      FOREIGN KEY(poem_id) REFERENCES poems(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS poem_comments (
      id BIGSERIAL PRIMARY KEY,
      poem_id BIGINT,
      user_id BIGINT,
      parent_comment_id BIGINT,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(poem_id) REFERENCES poems(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY(parent_comment_id) REFERENCES poem_comments(id) ON DELETE CASCADE
    );
    ALTER TABLE poem_comments ADD COLUMN IF NOT EXISTS parent_comment_id BIGINT;
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname='poem_comments_parent_comment_id_fkey'
          AND conrelid='poem_comments'::regclass
      ) THEN
        ALTER TABLE poem_comments
          ADD CONSTRAINT poem_comments_parent_comment_id_fkey
          FOREIGN KEY(parent_comment_id) REFERENCES poem_comments(id) ON DELETE CASCADE;
      END IF;
    END $$;
    CREATE INDEX IF NOT EXISTS idx_poem_comments_parent ON poem_comments(poem_id, parent_comment_id, created_at);

    CREATE TABLE IF NOT EXISTS poem_comment_likes (
      id BIGSERIAL PRIMARY KEY,
      comment_id BIGINT,
      user_id BIGINT,
      UNIQUE(comment_id, user_id),
      FOREIGN KEY(comment_id) REFERENCES poem_comments(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tags (
      id BIGSERIAL PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      color TEXT DEFAULT '#dc2626',
      is_system INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS forum_tags (
      id BIGSERIAL PRIMARY KEY,
      forum_id BIGINT,
      tag_id BIGINT,
      UNIQUE(forum_id, tag_id),
      FOREIGN KEY(forum_id) REFERENCES forums(id) ON DELETE CASCADE,
      FOREIGN KEY(tag_id) REFERENCES tags(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS books (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT,
      title TEXT NOT NULL,
      author_name TEXT NOT NULL DEFAULT '',
      preface TEXT DEFAULT '',
      karakterler TEXT DEFAULT '',
      kadro TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      slug TEXT UNIQUE,
      page_count INTEGER DEFAULT 0,
      is_hidden INTEGER DEFAULT 0,
      password_hash TEXT DEFAULT '',
      like_count INTEGER DEFAULT 0,
      share_count INTEGER DEFAULT 0,
      comment_count INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    ALTER TABLE books ADD COLUMN IF NOT EXISTS karakterler TEXT DEFAULT '';
    ALTER TABLE books ADD COLUMN IF NOT EXISTS kadro TEXT DEFAULT '';
    ALTER TABLE books ADD COLUMN IF NOT EXISTS author_name TEXT NOT NULL DEFAULT '';
    ALTER TABLE books ADD COLUMN IF NOT EXISTS is_hidden INTEGER DEFAULT 0;
    ALTER TABLE books ADD COLUMN IF NOT EXISTS allow_download INTEGER DEFAULT 1;
    ALTER TABLE books ADD COLUMN IF NOT EXISTS allow_pdf INTEGER DEFAULT 1;
    ALTER TABLE books ADD COLUMN IF NOT EXISTS is_unnamed INTEGER DEFAULT 0;
    ALTER TABLE books ADD COLUMN IF NOT EXISTS password_hash TEXT DEFAULT '';
    ALTER TABLE books ADD COLUMN IF NOT EXISTS like_count INTEGER DEFAULT 0;
    ALTER TABLE books ADD COLUMN IF NOT EXISTS share_count INTEGER DEFAULT 0;
    ALTER TABLE books ADD COLUMN IF NOT EXISTS comment_count INTEGER DEFAULT 0;

    CREATE TABLE IF NOT EXISTS book_likes (
      id BIGSERIAL PRIMARY KEY,
      book_id BIGINT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(book_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS book_comments (
      id BIGSERIAL PRIMARY KEY,
      book_id BIGINT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      edited_at TIMESTAMP
    );

    ALTER TABLE book_comments ADD COLUMN IF NOT EXISTS edited_at TIMESTAMP;

    CREATE TABLE IF NOT EXISTS book_access (
      book_id BIGINT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      granted_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY(book_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS book_chapters (
      id BIGSERIAL PRIMARY KEY,
      book_id BIGINT,
      title TEXT NOT NULL,
      order_num INTEGER DEFAULT 0,
      FOREIGN KEY(book_id) REFERENCES books(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS book_pages (
      id BIGSERIAL PRIMARY KEY,
      book_id BIGINT,
      chapter_id BIGINT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      page_num INTEGER DEFAULT 1,
      slug TEXT UNIQUE,
      image_url TEXT DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(book_id) REFERENCES books(id) ON DELETE CASCADE,
      FOREIGN KEY(chapter_id) REFERENCES book_chapters(id) ON DELETE SET NULL
    );
    ALTER TABLE book_pages ADD COLUMN IF NOT EXISTS is_published INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE book_pages ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

    CREATE TABLE IF NOT EXISTS book_page_drafts (
      page_id BIGINT PRIMARY KEY REFERENCES book_pages(id) ON DELETE CASCADE,
      chapter_id BIGINT REFERENCES book_chapters(id) ON DELETE SET NULL,
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      image_url TEXT DEFAULT '',
      page_num INTEGER,
      updated_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE book_page_drafts ADD COLUMN IF NOT EXISTS page_num INTEGER;

    CREATE TABLE IF NOT EXISTS groups (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE,
      description TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      banner_image TEXT DEFAULT '',
      owner_id BIGINT,
      type TEXT DEFAULT 'public',
      allow_chat INTEGER DEFAULT 1,
      allow_photos INTEGER DEFAULT 1,
      invite_only INTEGER DEFAULT 0,
      member_count INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(owner_id) REFERENCES users(id) ON DELETE SET NULL
    );
    ALTER TABLE groups ADD COLUMN IF NOT EXISTS banner_image TEXT DEFAULT '';
    ALTER TABLE groups ADD COLUMN IF NOT EXISTS logo_url TEXT DEFAULT '';

    CREATE TABLE IF NOT EXISTS group_members (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT,
      user_id BIGINT,
      role TEXT DEFAULT 'member',
      muted_until TIMESTAMP,
      joined_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(group_id, user_id),
      FOREIGN KEY(group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    ALTER TABLE group_members ADD COLUMN IF NOT EXISTS muted_until TIMESTAMP;
    ALTER TABLE groups ADD COLUMN IF NOT EXISTS visibility TEXT DEFAULT 'public';
    UPDATE groups SET visibility=CASE WHEN type='private' THEN 'private' WHEN invite_only=1 THEN 'invite' ELSE 'public' END WHERE visibility IS NULL OR visibility='';

    CREATE TABLE IF NOT EXISTS group_join_requests (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT,
      user_id BIGINT,
      status TEXT DEFAULT 'pending',
      rejection_reason TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW(),
      reviewed_at TIMESTAMP,
      reviewed_by BIGINT,
      FOREIGN KEY(group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    );
    ALTER TABLE group_join_requests DROP CONSTRAINT IF EXISTS group_join_requests_group_id_user_id_key;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_group_join_requests_pending_unique
      ON group_join_requests(group_id, user_id)
      WHERE status = 'pending';

    CREATE TABLE IF NOT EXISTS moderator_permissions (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT,
      user_id BIGINT,
      can_delete_messages INTEGER DEFAULT 0,
      can_ban_members INTEGER DEFAULT 0,
      can_edit_group INTEGER DEFAULT 0,
      can_manage_invites INTEGER DEFAULT 0,
      UNIQUE(group_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS group_messages (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT,
      user_id BIGINT,
      content TEXT,
      image_url TEXT DEFAULT '',
      image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
      shared_gif_url TEXT NOT NULL DEFAULT '',
      shared_song_id BIGINT,
      reply_to_id BIGINT,
      edited_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY(reply_to_id) REFERENCES group_messages(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS group_message_deletions (
      id BIGSERIAL PRIMARY KEY,
      message_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      deleted_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(message_id, user_id),
      FOREIGN KEY(message_id) REFERENCES group_messages(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS group_message_reactions (
      id BIGSERIAL PRIMARY KEY,
      message_id BIGINT NOT NULL REFERENCES group_messages(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE(message_id,user_id,emoji)
    );
    CREATE INDEX IF NOT EXISTS idx_group_message_reactions_message ON group_message_reactions(message_id);

    CREATE TABLE IF NOT EXISTS group_invites (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT,
      invite_code TEXT UNIQUE,
      created_by BIGINT,
      max_uses INTEGER DEFAULT 0,
      use_count INTEGER DEFAULT 0,
      expires_at TIMESTAMP,
      revoked_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE group_invites ADD COLUMN IF NOT EXISTS max_uses INTEGER DEFAULT 0;
    ALTER TABLE group_invites ADD COLUMN IF NOT EXISTS use_count INTEGER DEFAULT 0;
    ALTER TABLE group_invites ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP;
    ALTER TABLE group_invites ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMP;
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMP;
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS reply_to_id BIGINT REFERENCES group_messages(id) ON DELETE SET NULL;
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS image_urls JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS voice_url TEXT;
    -- NSFW koruması
    ALTER TABLE photos ADD COLUMN IF NOT EXISTS is_nsfw SMALLINT NOT NULL DEFAULT 0;
    ALTER TABLE photos ADD COLUMN IF NOT EXISTS nsfw_score REAL;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS is_nsfw SMALLINT NOT NULL DEFAULT 0;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS nsfw_score REAL;
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS is_nsfw SMALLINT NOT NULL DEFAULT 0;
    ALTER TABLE stories ADD COLUMN IF NOT EXISTS nsfw_score REAL;
    -- Yıldızlı mesajlar (kişiye özel)
    CREATE TABLE IF NOT EXISTS dm_message_stars (
      message_id BIGINT NOT NULL REFERENCES dm_messages(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (message_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_dm_message_stars_user ON dm_message_stars(user_id, created_at DESC);
    -- Kullanıcı dinleme geçmişi (şifre kurtarmada "son dinlediğin 2 şarkı" için)
    CREATE TABLE IF NOT EXISTS user_song_plays (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      played_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_user_song_plays_user ON user_song_plays(user_id, played_at DESC);
    -- Dinleme gecmisi ekranindaki arama/tarih suzgecleri icin.
    CREATE INDEX IF NOT EXISTS idx_user_song_plays_song ON user_song_plays(user_id, song_id);
    -- Giriş kayıtları (güvenlik sayfası)
    CREATE TABLE IF NOT EXISTS login_events (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      session_token TEXT,
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      device TEXT NOT NULL DEFAULT '',
      browser TEXT NOT NULL DEFAULT '',
      os TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'success',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_login_events_user ON login_events(user_id, created_at DESC);
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMP NOT NULL DEFAULT NOW();
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip TEXT NOT NULL DEFAULT '';
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent TEXT NOT NULL DEFAULT '';
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device TEXT NOT NULL DEFAULT '';
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS browser TEXT NOT NULL DEFAULT '';
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS os TEXT NOT NULL DEFAULT '';
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT '';
    CREATE TABLE IF NOT EXISTS nsfw_flags (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      content_type TEXT NOT NULL,
      content_id BIGINT,
      media_url TEXT NOT NULL DEFAULT '',
      score REAL,
      action TEXT NOT NULL DEFAULT 'blocked',
      status TEXT NOT NULL DEFAULT 'open',
      reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_nsfw_flags_status_created ON nsfw_flags(status, created_at DESC);
    ALTER TABLE nsfw_flags ADD COLUMN IF NOT EXISTS provider TEXT DEFAULT '';
    ALTER TABLE nsfw_flags ADD COLUMN IF NOT EXISTS detail TEXT DEFAULT '';
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS voice_duration INTEGER;
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS voice_waveform JSONB;
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS voice_listened_at TIMESTAMP;
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS shared_gif_url TEXT NOT NULL DEFAULT '';
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS shared_song_id BIGINT;
    ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS song_start_seconds INTEGER NOT NULL DEFAULT 0;

    CREATE TABLE IF NOT EXISTS photos (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      url TEXT NOT NULL,
      public_id TEXT DEFAULT '',
      caption TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
      CREATE TABLE IF NOT EXISTS photo_likes (
        id BIGSERIAL PRIMARY KEY,
        photo_id BIGINT NOT NULL,
        user_id BIGINT NOT NULL,
        created_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(photo_id, user_id),
        FOREIGN KEY(photo_id) REFERENCES photos(id) ON DELETE CASCADE,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS photo_comments (
        id BIGSERIAL PRIMARY KEY,
        photo_id BIGINT NOT NULL,
        user_id BIGINT,
        content TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT NOW(),
        FOREIGN KEY(photo_id) REFERENCES photos(id) ON DELETE CASCADE,
        FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      -- Rozet alanları eski kurulumlarda daha aşağıdaki bakım bloğunda eklenir;
      -- eski rozet migrasyonunun güvenli çalışması için burada da garanti edilir.
      ALTER TABLE users ADD COLUMN IF NOT EXISTS badge_name TEXT DEFAULT '';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS badge_icon TEXT DEFAULT '';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS badge_color TEXT DEFAULT '#6b7280';

      CREATE TABLE IF NOT EXISTS badges (
        id BIGSERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        icon TEXT DEFAULT '',
        color TEXT DEFAULT '#6b7280',
        is_hidden INTEGER DEFAULT 0,
        is_system INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT NOW()
      );
      ALTER TABLE badges ADD COLUMN IF NOT EXISTS is_hidden INTEGER DEFAULT 0;
      ALTER TABLE badges ADD COLUMN IF NOT EXISTS is_system INTEGER DEFAULT 0;
      INSERT INTO badges (name, icon, color, is_hidden, is_system, created_at)
      SELECT 'VMB', 'fas fa-shield', '#facc15', 1, 1, NOW()
      WHERE NOT EXISTS (SELECT 1 FROM badges WHERE name='VMB');
      UPDATE badges SET icon='fas fa-shield', color='#facc15', is_hidden=1, is_system=1 WHERE name='VMB';

      -- Bir kullanıcı birden fazla topluluk rozetine sahip olabilir.
      -- Eski badge_name alanı geriye dönük uyumluluk ve VMB üyeliği için korunur.
      CREATE TABLE IF NOT EXISTS user_badges (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        badge_id BIGINT NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
        assigned_at TIMESTAMP DEFAULT NOW(),
        assigned_by TEXT DEFAULT '',
        UNIQUE(user_id, badge_id)
      );
      CREATE INDEX IF NOT EXISTS idx_user_badges_user ON user_badges(user_id);
      CREATE INDEX IF NOT EXISTS idx_user_badges_badge ON user_badges(badge_id);
      INSERT INTO user_badges (user_id, badge_id, assigned_at, assigned_by)
      SELECT u.id, b.id, COALESCE(u.created_at, NOW()), 'legacy'
      FROM users u
      JOIN badges b ON LOWER(TRIM(b.name)) = LOWER(TRIM(u.badge_name))
      WHERE COALESCE(TRIM(u.badge_name), '') <> ''
        AND COALESCE(b.is_system, 0) = 0
      ON CONFLICT (user_id, badge_id) DO NOTHING;

      -- Kullanıcıların kazandıkları rozetleri profilinde gösterip göstermeme tercihi.
      -- badge_key; özel rozetler için custom:<id>, sistem rozetleri için sabit anahtar kullanır.
      CREATE TABLE IF NOT EXISTS user_badge_visibility (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        badge_key TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        updated_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(user_id, badge_key)
      );
      CREATE INDEX IF NOT EXISTS idx_user_badge_visibility_user ON user_badge_visibility(user_id);

      CREATE TABLE IF NOT EXISTS gifts (
        id BIGSERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        sender_id BIGINT NOT NULL,
        recipient_id BIGINT,
        recipient_username TEXT DEFAULT '',
        type TEXT NOT NULL,
        redeemed INTEGER DEFAULT 0,
        redeemed_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW(),
        FOREIGN KEY(sender_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY(recipient_id) REFERENCES users(id) ON DELETE SET NULL
      );

    CREATE TABLE IF NOT EXISTS system_logs (
      id BIGSERIAL PRIMARY KEY,
      actor TEXT,
      action TEXT,
      target TEXT DEFAULT '',
      detail TEXT DEFAULT '',
      ip TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      device TEXT DEFAULT '',
      operating_system TEXT DEFAULT '',
      country TEXT DEFAULT '',
      city TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS user_agent TEXT DEFAULT '';
    ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS device TEXT DEFAULT '';
    ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS operating_system TEXT DEFAULT '';
    ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS country TEXT DEFAULT '';
    ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS city TEXT DEFAULT '';

    CREATE TABLE IF NOT EXISTS quick_registration_logs (
      id UUID PRIMARY KEY,
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'started',
      username TEXT NOT NULL DEFAULT '',
      nickname TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      birth_date DATE,
      tag_permission TEXT NOT NULL DEFAULT 'everyone',
      is_private INTEGER NOT NULL DEFAULT 0,
      homepage_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
      profile_visibility JSONB NOT NULL DEFAULT '{}'::jsonb,
      show_level_badge INTEGER NOT NULL DEFAULT 1,
      show_level_progress INTEGER NOT NULL DEFAULT 1,
      two_factor_method TEXT NOT NULL DEFAULT 'none',
      avatar_url TEXT NOT NULL DEFAULT '',
      selected_avatar_url TEXT NOT NULL DEFAULT '',
      user_id BIGINT,
      created_at TIMESTAMP DEFAULT NOW(),
      completed_at TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_quick_registration_logs_created_at
      ON quick_registration_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS friendships (
      id BIGSERIAL PRIMARY KEY,
      requester_id BIGINT NOT NULL,
      addressee_id BIGINT NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(requester_id, addressee_id),
      FOREIGN KEY(requester_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(addressee_id) REFERENCES users(id) ON DELETE CASCADE
    );
    INSERT INTO follows (follower_id, following_id, status)
    SELECT requester_id, addressee_id, 'accepted' FROM friendships WHERE status='accepted'
    ON CONFLICT (follower_id, following_id) DO UPDATE SET status='accepted';
    INSERT INTO follows (follower_id, following_id, status)
    SELECT addressee_id, requester_id, 'accepted' FROM friendships WHERE status='accepted'
    ON CONFLICT (follower_id, following_id) DO UPDATE SET status='accepted';

    CREATE TABLE IF NOT EXISTS blocks (
      id BIGSERIAL PRIMARY KEY,
      blocker_id BIGINT NOT NULL,
      blocked_id BIGINT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(blocker_id, blocked_id),
      FOREIGN KEY(blocker_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(blocked_id) REFERENCES users(id) ON DELETE CASCADE
    );
    ALTER TABLE blocks ADD COLUMN IF NOT EXISTS hide_until TIMESTAMP NOT NULL DEFAULT NOW();
    ALTER TABLE blocks ADD COLUMN IF NOT EXISTS fake_profile INTEGER NOT NULL DEFAULT 0;

    CREATE TABLE IF NOT EXISTS dm_conversations (
      id BIGSERIAL PRIMARY KEY,
      user1_id BIGINT NOT NULL,
      user2_id BIGINT NOT NULL,
      hidden_by_user1 INTEGER DEFAULT 0,
      hidden_by_user2 INTEGER DEFAULT 0,
      hidden_pass_user1 TEXT DEFAULT '',
      hidden_pass_user2 TEXT DEFAULT '',
      shared_theme_key TEXT DEFAULT '',
      shared_theme_updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      shared_theme_updated_at TIMESTAMP,
      last_message_at TIMESTAMP DEFAULT NOW(),
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(user1_id, user2_id),
      FOREIGN KEY(user1_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(user2_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS dm_user_settings (
      user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      search_code_hash TEXT DEFAULT '',
      search_unlock_enabled INTEGER NOT NULL DEFAULT 0,
      icon_unlock_enabled INTEGER NOT NULL DEFAULT 0,
      icon_code_hash TEXT DEFAULT '',
      default_theme_key TEXT NOT NULL DEFAULT 'default',
      default_theme_custom INTEGER NOT NULL DEFAULT 0,
      first_dm_theme_prompt_completed INTEGER NOT NULL DEFAULT 0,
      read_receipts_enabled INTEGER NOT NULL DEFAULT 1,
      show_online_status INTEGER NOT NULL DEFAULT 1,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS default_theme_key TEXT NOT NULL DEFAULT 'default';
    ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS default_theme_custom INTEGER NOT NULL DEFAULT 0;
    UPDATE dm_user_settings SET default_theme_custom=1 WHERE default_theme_key<>'default' AND default_theme_custom=0;
    ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS first_dm_theme_prompt_completed INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS read_receipts_enabled INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS show_online_status INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW();
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS shared_theme_key TEXT DEFAULT '';
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS shared_theme_updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS shared_theme_updated_at TIMESTAMP;
    CREATE TABLE IF NOT EXISTS dm_conversation_user_themes (
      conversation_id BIGINT NOT NULL REFERENCES dm_conversations(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      theme_key TEXT NOT NULL DEFAULT 'default',
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY(conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS videos (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      video_url TEXT NOT NULL,
      thumbnail_url TEXT DEFAULT '',
      location TEXT DEFAULT '',
      sound_name TEXT DEFAULT '',
      allow_comments INTEGER DEFAULT 1,
      show_likes INTEGER DEFAULT 1,
      is_reals INTEGER DEFAULT 0,
      like_count INTEGER DEFAULT 0,
      comment_count INTEGER DEFAULT 0,
      slug TEXT UNIQUE,
      views INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS duration_seconds INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS location TEXT DEFAULT '';
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS sound_name TEXT DEFAULT '';
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS allow_comments INTEGER DEFAULT 1;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS show_likes INTEGER DEFAULT 1;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS is_reals INTEGER DEFAULT 0;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS like_count INTEGER DEFAULT 0;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS comment_count INTEGER DEFAULT 0;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS song_id BIGINT;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS song_start_seconds INTEGER DEFAULT 0;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS media_filter TEXT NOT NULL DEFAULT 'none';
    -- CigStudio: video gorunurlugu ve askiya alma.
    -- visibility: public (herkese acik) | unlisted (baglanti ile) | private (gizli)
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public';
    -- Askiya alinan video yayindan kalkar ama silinmez; sahibi ve admin gorur.
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS is_suspended INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMP;
    ALTER TABLE videos ADD COLUMN IF NOT EXISTS suspended_reason TEXT DEFAULT '';
    CREATE INDEX IF NOT EXISTS idx_videos_owner_studio ON videos(user_id, is_reals, created_at DESC);

    -- Yonetim paneli erisim kaydi: paneli kim ne zaman acti, sifreyle
    -- girebildi mi, hangi cihaz ve IP ile.
    -- Guvenlik taramasi: kaynak dosyalarin butunlugu, zararli kod kaliplari
    -- ve yapilandirma aciklari. Her tarama bir satir, bulgular ayri tabloda.
    CREATE TABLE IF NOT EXISTS security_scans (
      id BIGSERIAL PRIMARY KEY,
      mode TEXT NOT NULL DEFAULT 'manual',
      started_at TIMESTAMP DEFAULT NOW(),
      finished_at TIMESTAMP,
      duration_ms INTEGER DEFAULT 0,
      files_scanned INTEGER DEFAULT 0,
      bytes_scanned BIGINT DEFAULT 0,
      critical_count INTEGER DEFAULT 0,
      warning_count INTEGER DEFAULT 0,
      info_count INTEGER DEFAULT 0,
      changed_count INTEGER DEFAULT 0,
      status TEXT DEFAULT 'running',
      error TEXT DEFAULT '',
      started_by TEXT DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_security_scans_time ON security_scans(started_at DESC);

    CREATE TABLE IF NOT EXISTS security_scan_findings (
      id BIGSERIAL PRIMARY KEY,
      scan_id BIGINT NOT NULL REFERENCES security_scans(id) ON DELETE CASCADE,
      severity TEXT NOT NULL DEFAULT 'info',
      category TEXT DEFAULT '',
      file_path TEXT DEFAULT '',
      line_number INTEGER,
      title TEXT DEFAULT '',
      detail TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_security_findings_scan ON security_scan_findings(scan_id, severity);

    -- Dosya parmak izleri: bir sonraki taramada degisen dosyalari yakalamak icin.
    CREATE TABLE IF NOT EXISTS security_file_hashes (
      file_path TEXT PRIMARY KEY,
      sha256 TEXT NOT NULL,
      size_bytes BIGINT DEFAULT 0,
      seen_at TIMESTAMP DEFAULT NOW()
    );

    -- Akilli Algoritma: YouTube muziklerinde reklam/alakasiz video ayiklama.
    -- mode='block' o parcayi her zaman eler, mode='allow' hicbir kurala
    -- takilmamasini saglar (elle "bunu cikarma" demek icin).
    CREATE TABLE IF NOT EXISTS music_filter_entries (
      id BIGSERIAL PRIMARY KEY,
      youtube_id TEXT NOT NULL UNIQUE,
      title TEXT DEFAULT '',
      channel TEXT DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'block',
      reason TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_music_filter_mode ON music_filter_entries(mode, created_at DESC);

    -- Elenen parcalarin kaydi: neyin neden elendigi panelden gorulebilsin.
    CREATE TABLE IF NOT EXISTS music_filter_log (
      id BIGSERIAL PRIMARY KEY,
      youtube_id TEXT NOT NULL,
      title TEXT DEFAULT '',
      channel TEXT DEFAULT '',
      reason TEXT DEFAULT '',
      source TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_music_filter_log_time ON music_filter_log(created_at DESC);

    CREATE TABLE IF NOT EXISTS admin_access_log (
      id BIGSERIAL PRIMARY KEY,
      event TEXT NOT NULL,
      username TEXT DEFAULT '',
      user_id BIGINT,
      is_super_admin INTEGER NOT NULL DEFAULT 0,
      success INTEGER NOT NULL DEFAULT 0,
      reason TEXT DEFAULT '',
      ip TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      device TEXT DEFAULT '',
      operating_system TEXT DEFAULT '',
      browser TEXT DEFAULT '',
      country TEXT DEFAULT '',
      city TEXT DEFAULT '',
      session_token TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_admin_access_log_time ON admin_access_log(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_admin_access_log_event ON admin_access_log(event, created_at DESC);

    CREATE TABLE IF NOT EXISTS video_likes (
      id BIGSERIAL PRIMARY KEY,
      video_id BIGINT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(video_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS video_saves (
      id BIGSERIAL PRIMARY KEY,
      video_id BIGINT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(video_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS video_comments (
      id BIGSERIAL PRIMARY KEY,
      video_id BIGINT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP,
      is_pinned BOOLEAN NOT NULL DEFAULT FALSE
    );
    ALTER TABLE video_comments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP;
    ALTER TABLE video_comments ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;
    DO $$
    DECLARE
      pinned_data_type TEXT;
    BEGIN
      SELECT data_type INTO pinned_data_type
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'video_comments'
        AND column_name = 'is_pinned';

      IF pinned_data_type IS NOT NULL AND pinned_data_type <> 'boolean' THEN
        ALTER TABLE video_comments ALTER COLUMN is_pinned DROP DEFAULT;
        ALTER TABLE video_comments
          ALTER COLUMN is_pinned TYPE BOOLEAN
          USING LOWER(TRIM(is_pinned::text)) IN ('1', 't', 'true', 'yes', 'on');
        ALTER TABLE video_comments ALTER COLUMN is_pinned SET DEFAULT FALSE;
        ALTER TABLE video_comments ALTER COLUMN is_pinned SET NOT NULL;
      END IF;
    END $$;
    CREATE TABLE IF NOT EXISTS photo_comment_likes (
      id BIGSERIAL PRIMARY KEY,
      comment_id BIGINT NOT NULL REFERENCES photo_comments(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(comment_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS dm_messages (
      id BIGSERIAL PRIMARY KEY,
      conversation_id BIGINT NOT NULL,
      sender_id BIGINT NOT NULL,
      content TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
      image_view_limit INTEGER NOT NULL DEFAULT 0,
      image_view_count INTEGER NOT NULL DEFAULT 0,
      shared_forum_id BIGINT,
      shared_video_id BIGINT,
      shared_book_id BIGINT,
      shared_photo_id BIGINT,
      shared_story_id BIGINT,
      shared_newspaper_id BIGINT REFERENCES newspapers(id) ON DELETE SET NULL,
      shared_song_id BIGINT,
      song_start_seconds INTEGER NOT NULL DEFAULT 0,
      shared_gif_url TEXT NOT NULL DEFAULT '',
      reply_to_id BIGINT,
      deleted_by_sender INTEGER DEFAULT 0,
      deleted_by_receiver INTEGER DEFAULT 0,
      deleted_for_all INTEGER DEFAULT 0,
      deleted_by_sender_at TIMESTAMP,
      deleted_by_receiver_at TIMESTAMP,
      deleted_for_all_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(conversation_id) REFERENCES dm_conversations(id) ON DELETE CASCADE,
      FOREIGN KEY(sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(shared_forum_id) REFERENCES forums(id) ON DELETE SET NULL,
      FOREIGN KEY(shared_video_id) REFERENCES videos(id) ON DELETE SET NULL,
      FOREIGN KEY(shared_book_id) REFERENCES books(id) ON DELETE SET NULL,
      FOREIGN KEY(reply_to_id) REFERENCES dm_messages(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS dm_message_reactions (
      id BIGSERIAL PRIMARY KEY,
      message_id BIGINT NOT NULL REFERENCES dm_messages(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE(message_id,user_id,emoji)
    );
    CREATE INDEX IF NOT EXISTS idx_dm_message_reactions_message ON dm_message_reactions(message_id);

    -- CigCig resmi bildirim sohbeti: yalnızca yanıtlanabilir, silinemez, tepkilenemez.
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS is_system INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS is_system INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_system_account INTEGER NOT NULL DEFAULT 0;
    CREATE INDEX IF NOT EXISTS idx_dm_conversations_system ON dm_conversations(is_system) WHERE is_system=1;

    ALTER TABLE forums ADD COLUMN IF NOT EXISTS allow_sharing INTEGER DEFAULT 1;
    ALTER TABLE forums ADD COLUMN IF NOT EXISTS share_count INTEGER DEFAULT 0;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS shared_video_id BIGINT;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS shared_book_id BIGINT;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS shared_photo_id BIGINT;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS shared_story_id BIGINT;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS shared_newspaper_id BIGINT REFERENCES newspapers(id) ON DELETE SET NULL;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS shared_song_id BIGINT;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS song_start_seconds INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS shared_gif_url TEXT NOT NULL DEFAULT '';
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS image_view_limit INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS image_view_count INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS voice_url TEXT NOT NULL DEFAULT '';
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS voice_duration INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS voice_waveform JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS voice_listened_at TIMESTAMPTZ;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS image_urls JSONB NOT NULL DEFAULT '[]'::jsonb;
    -- Sohbete dusen arama kaydi (Instagram'daki gibi): ne zaman arandi,
    -- ne kadar surdu, cevapsiz mi reddedildi mi.
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS call_event JSONB;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS deleted_by_sender_at TIMESTAMP;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS deleted_by_receiver_at TIMESTAMP;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS deleted_for_all_at TIMESTAMP;
    UPDATE dm_messages SET shared_newspaper_id=NULL
      WHERE shared_newspaper_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM newspapers WHERE newspapers.id=dm_messages.shared_newspaper_id);
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname='dm_messages_shared_newspaper_id_fkey'
          AND conrelid='dm_messages'::regclass
      ) THEN
        ALTER TABLE dm_messages
          ADD CONSTRAINT dm_messages_shared_newspaper_id_fkey
          FOREIGN KEY(shared_newspaper_id) REFERENCES newspapers(id) ON DELETE SET NULL;
      END IF;
    END $$;
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS read_until_user1 BIGINT DEFAULT 0;
      ALTER TABLE photos ADD COLUMN IF NOT EXISTS show_likes INTEGER DEFAULT 1;
      ALTER TABLE photos ADD COLUMN IF NOT EXISTS allow_comments INTEGER DEFAULT 1;
      ALTER TABLE photos ADD COLUMN IF NOT EXISTS allow_shares INTEGER DEFAULT 1;
      ALTER TABLE photos ADD COLUMN IF NOT EXISTS like_count INTEGER DEFAULT 0;
      ALTER TABLE photos ADD COLUMN IF NOT EXISTS comment_count INTEGER DEFAULT 0;
      ALTER TABLE photos ADD COLUMN IF NOT EXISTS share_count INTEGER DEFAULT 0;
      ALTER TABLE photos ADD COLUMN IF NOT EXISTS public_id TEXT DEFAULT '';
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS read_until_user2 BIGINT DEFAULT 0;
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS muted_until_user1 TIMESTAMP;
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS muted_until_user2 TIMESTAMP;
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS mute_forever_user1 INTEGER DEFAULT 0;
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS mute_forever_user2 INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_since TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS vip_since TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS plus_since TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS level_since TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS spotify_id TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS spotify_token TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS spotify_refresh TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS spotify_show INTEGER DEFAULT 1;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS spotify_expires BIGINT DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS title TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS location TEXT DEFAULT '';
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS read_at TIMESTAMP;
    ALTER TABLE dm_messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMP;
    CREATE INDEX IF NOT EXISTS idx_dm_messages_conversation_created ON dm_messages(conversation_id, created_at, id);

    CREATE TABLE IF NOT EXISTS announcements (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      bg_color TEXT DEFAULT '#dc2626',
      text_color TEXT DEFAULT '#ffffff',
      border_color TEXT DEFAULT '#991b1b',
      position TEXT DEFAULT 'top',
      size TEXT DEFAULT 'normal',
      expires_at TIMESTAMP,
      active INTEGER DEFAULT 1,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS admin_permissions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT UNIQUE NOT NULL,
      can_ban_users INTEGER DEFAULT 0,
      can_delete_content INTEGER DEFAULT 0,
      can_edit_content INTEGER DEFAULT 0,
      can_manage_levels INTEGER DEFAULT 0,
      can_manage_tags INTEGER DEFAULT 0,
      can_manage_announcements INTEGER DEFAULT 0,
      can_view_logs INTEGER DEFAULT 0,
      can_manage_settings INTEGER DEFAULT 0,
      can_manage_admins INTEGER DEFAULT 0,
      can_view_users INTEGER DEFAULT 1,
      granted_by BIGINT,
      granted_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    ALTER TABLE settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();
    ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_permissions_id BIGINT;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_suspend_content INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_restrict_users INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_review_artists INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_assign_badges INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_view_store INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_view_groups INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_view_stories INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_view_reals INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_view_levels INTEGER DEFAULT 0;
    -- Yeni bolumler icin yetkiler (Admin Yonetimi ekraninda tek tek verilir).
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_music_filter INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_run_security_scan INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_view_admin_access INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_firewall INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_studio INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_newspapers INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_playlists INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_nsfw INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_ads INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_shop INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_view_reports INTEGER DEFAULT 0;
    ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_notifications INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_role TEXT DEFAULT '';
    -- Profil fotografi dongusu: 1 = otomatik degissin, 0 = yalnizca ana profil.
    ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_rotation INTEGER DEFAULT 1;
    CREATE TABLE IF NOT EXISTS user_restrictions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restriction_type TEXT NOT NULL CHECK (restriction_type IN ('photo','story','reals','music','comment','forum','message','group')),
      reason TEXT NOT NULL,
      starts_at TIMESTAMP NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMP,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      revoked_at TIMESTAMP,
      revoked_by BIGINT REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_user_restrictions_active ON user_restrictions(user_id, restriction_type, expires_at);
    CREATE TABLE IF NOT EXISTS content_suspensions (
      id BIGSERIAL PRIMARY KEY,
      content_type TEXT NOT NULL CHECK (content_type IN ('forum','book','photo','video','reals','story','song','group')),
      content_id BIGINT NOT NULL,
      reason TEXT NOT NULL,
      suspended_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(content_type, content_id)
    );
    CREATE TABLE IF NOT EXISTS user_content_archive (
      owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content_type TEXT NOT NULL CHECK (content_type IN ('song','forum','book','photo','story','newspaper','poem','video','reals','playlist')),
      content_id TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('archived','trash')),
      content_data JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (owner_id, content_type, content_id)
    );
    CREATE INDEX IF NOT EXISTS idx_user_content_archive_state
      ON user_content_archive (owner_id, state, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_user_content_archive_content
      ON user_content_archive (content_type, content_id);
    ALTER TABLE groups ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'active';
    ALTER TABLE groups ADD COLUMN IF NOT EXISTS moderation_reason TEXT DEFAULT '';
    ALTER TABLE groups ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMP;
    ALTER TABLE groups ADD COLUMN IF NOT EXISTS moderated_by BIGINT REFERENCES users(id) ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS idx_groups_moderation_status ON groups(moderation_status);
    CREATE TABLE IF NOT EXISTS group_member_restrictions (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restriction_type TEXT NOT NULL CHECK (restriction_type IN ('ban')),
      reason TEXT NOT NULL,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      revoked_at TIMESTAMP,
      UNIQUE(group_id, user_id, restriction_type)
    );
    CREATE INDEX IF NOT EXISTS idx_group_member_restrictions_active ON group_member_restrictions(group_id, user_id, revoked_at);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_artist INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS artist_since TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS artist_display_name TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS artist_bio TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS artist_genre TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS artist_website TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS badge_name TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS badge_icon TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS badge_color TEXT DEFAULT '#6b7280';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS badge_display TEXT DEFAULT 'level';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_vmb INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS vmb_granted_at TIMESTAMP;
    UPDATE users
      SET badge_name='VMB', badge_icon='fas fa-shield', badge_color='#facc15'
      WHERE is_vmb=1
        AND LOWER(COALESCE(badge_name,'')) NOT IN ('vmb','vmb yönetim');
    -- Eski sürümlerde rozet atanmış ancak is_vmb alanı güncellenmemiş olabilir.
    -- Özel VMB rozetini üyelik kaynağıyla senkronla.
    UPDATE users
      SET is_vmb=1, vmb_granted_at=COALESCE(vmb_granted_at,NOW()),
          badge_name=CASE WHEN LOWER(COALESCE(badge_name,''))='vmb yönetim' THEN 'VMB Yönetim' ELSE 'VMB' END,
          badge_icon=CASE WHEN LOWER(COALESCE(badge_name,''))='vmb yönetim' THEN 'fas fa-crown' ELSE 'fas fa-shield-halved' END,
          badge_color=CASE WHEN LOWER(COALESCE(badge_name,''))='vmb yönetim' THEN '#fbbf24' ELSE '#facc15' END
      WHERE LOWER(COALESCE(badge_name,'')) IN ('vmb','vmb yönetim');
    ALTER TABLE users ADD COLUMN IF NOT EXISTS delete_requested_at TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_deleted INTEGER DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_mentions INTEGER DEFAULT 1;
    -- Kullanici ana sayfa sirasini KENDI mi secti? Hizli kayitta bu alana sitenin
    -- varsayilani kopyalaniyor; onu kisisel secim saymamak icin ayri bayrak tutuyoruz.
    -- "Onerilen muzikleri sifirla" oncesi dinlenme sayaclarinin yedegi.
    -- Yetkili sifirlamayi geri alabilsin diye tutulur.
    CREATE TABLE IF NOT EXISTS song_play_count_backups (
      id BIGSERIAL PRIMARY KEY,
      created_at TIMESTAMP DEFAULT NOW(),
      created_by TEXT DEFAULT '',
      song_count INTEGER DEFAULT 0,
      total_plays BIGINT DEFAULT 0,
      view_events_saved INTEGER DEFAULT 0,
      restored_at TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS song_play_count_backup_items (
      backup_id BIGINT NOT NULL REFERENCES song_play_count_backups(id) ON DELETE CASCADE,
      song_id BIGINT NOT NULL,
      play_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (backup_id, song_id)
    );
    CREATE TABLE IF NOT EXISTS song_view_event_backup_items (
      id BIGSERIAL PRIMARY KEY,
      backup_id BIGINT NOT NULL REFERENCES song_play_count_backups(id) ON DELETE CASCADE,
      content_id BIGINT NOT NULL,
      user_id BIGINT,
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT DEFAULT '',
      viewed_at TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_song_view_event_backup_backup ON song_view_event_backup_items(backup_id);

    ALTER TABLE users ADD COLUMN IF NOT EXISTS homepage_sections_custom INTEGER DEFAULT 0;
    -- "Yeni Hesap Korumasi" ayni IP'li hesaplari arar; indeks olmadan yavas kalir.
    CREATE INDEX IF NOT EXISTS idx_users_ip ON users(ip) WHERE ip <> '';
    -- Yalnizca sahibine gorunen konu: yetkili bir konuyu silmeden gorunurlukten kaldirabilir.
    ALTER TABLE forums ADD COLUMN IF NOT EXISTS owner_only INTEGER DEFAULT 0;
    ALTER TABLE forums ADD COLUMN IF NOT EXISTS banner_fit TEXT DEFAULT 'cover';
    ALTER TABLE forums ADD COLUMN IF NOT EXISTS images TEXT DEFAULT '[]';
    ALTER TABLE forums ADD COLUMN IF NOT EXISTS thumbnail TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS name_color_mode TEXT DEFAULT 'solid';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS name_gradient TEXT DEFAULT '';
    ALTER TABLE photos ADD COLUMN IF NOT EXISTS title TEXT DEFAULT '';
    ALTER TABLE photos ADD COLUMN IF NOT EXISTS location TEXT DEFAULT '';
    ALTER TABLE photos ADD COLUMN IF NOT EXISTS song_id BIGINT;
    ALTER TABLE photos ADD COLUMN IF NOT EXISTS song_start_seconds INTEGER DEFAULT 0;
    ALTER TABLE photos ADD COLUMN IF NOT EXISTS image_urls JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE photos ADD COLUMN IF NOT EXISTS close_friends_only INTEGER NOT NULL DEFAULT 0;

    CREATE TABLE IF NOT EXISTS photo_ads (
      id BIGSERIAL PRIMARY KEY,
      portal_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      site_url TEXT NOT NULL,
      image_url TEXT NOT NULL,
      show_likes INTEGER DEFAULT 1,
      allow_comments INTEGER DEFAULT 1,
      allow_shares INTEGER DEFAULT 1,
      active INTEGER DEFAULT 1,
      priority INTEGER DEFAULT 0,
      click_count INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS ad_submissions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      type TEXT NOT NULL CHECK (type IN ('music','photo','reals')),
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      site_url TEXT DEFAULT '',
      media_url TEXT NOT NULL,
      cover_url TEXT DEFAULT '',
      show_likes INTEGER DEFAULT 1,
      allow_comments INTEGER DEFAULT 1,
      allow_shares INTEGER DEFAULT 1,
      status TEXT DEFAULT 'pending',
      portal_code TEXT UNIQUE NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE ad_submissions DROP CONSTRAINT IF EXISTS ad_submissions_type_check;
    ALTER TABLE ad_submissions ADD CONSTRAINT ad_submissions_type_check CHECK (type IN ('music','photo','reals'));

    CREATE TABLE IF NOT EXISTS notifications (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      type TEXT NOT NULL,
      actor_username TEXT DEFAULT '',
      actor_avatar TEXT DEFAULT '',
      title TEXT DEFAULT '',
      body TEXT DEFAULT '',
      link TEXT DEFAULT '',
      is_read INTEGER DEFAULT 0,
      expires_at TIMESTAMPTZ,
      broadcast_id BIGINT,
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS broadcast_id BIGINT;
    CREATE TABLE IF NOT EXISTS admin_notification_broadcasts (
      id BIGSERIAL PRIMARY KEY,
      title VARCHAR(120) NOT NULL,
      body VARCHAR(2000) NOT NULL,
      link VARCHAR(500) NOT NULL DEFAULT '',
      expires_at TIMESTAMPTZ,
      recipient_count INTEGER NOT NULL DEFAULT 0,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_broadcast_recipient
      ON notifications(user_id,broadcast_id) WHERE broadcast_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);
    CREATE TABLE IF NOT EXISTS push_preferences (
      user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      messages BOOLEAN NOT NULL DEFAULT TRUE,
      message_previews BOOLEAN NOT NULL DEFAULT TRUE,
      social BOOLEAN NOT NULL DEFAULT TRUE,
      communities BOOLEAN NOT NULL DEFAULT TRUE,
      system BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS push_delivery_queue (
      notification_id BIGINT PRIMARY KEY REFERENCES notifications(id) ON DELETE CASCADE,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_push_delivery_queue_next_attempt ON push_delivery_queue(next_attempt_at);
    CREATE OR REPLACE FUNCTION enqueue_notification_push() RETURNS TRIGGER AS $$
    BEGIN
      IF NEW.type IN ('restriction','content_suspended')
        OR NOT EXISTS (
          SELECT 1 FROM users u
          WHERE u.id=NEW.user_id
            AND LOWER(u.username)=LOWER(LTRIM(BTRIM(COALESCE(NEW.actor_username,'')),'@'))
        ) THEN
        INSERT INTO push_delivery_queue(notification_id)
        VALUES(NEW.id)
        ON CONFLICT(notification_id) DO NOTHING;
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    DROP TRIGGER IF EXISTS notifications_push_delivery_trigger ON notifications;
    CREATE TRIGGER notifications_push_delivery_trigger
      AFTER INSERT ON notifications
      FOR EACH ROW EXECUTE FUNCTION enqueue_notification_push();
    CREATE TABLE IF NOT EXISTS store_products (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      features TEXT DEFAULT '[]',
      type TEXT NOT NULL,
      price NUMERIC(10,2) NOT NULL DEFAULT 0,
      original_price NUMERIC(10,2) DEFAULT NULL,
      duration_days INTEGER NOT NULL DEFAULT 30,
      visible INTEGER NOT NULL DEFAULT 1,
      purchase_enabled INTEGER NOT NULL DEFAULT 1,
      badge_color TEXT DEFAULT '#fbbf24',
      badge_icon TEXT DEFAULT 'fas fa-gem',
      sort_order INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE store_products ADD COLUMN IF NOT EXISTS purchase_enabled INTEGER NOT NULL DEFAULT 1;
    INSERT INTO store_products (name,description,features,type,price,duration_days,visible,purchase_enabled,badge_color,badge_icon,sort_order)
    SELECT 'Kırmızı Tik','CigCig tarafından doğrulanmış hesap rozeti. Bu ürün şu anda satın alınamaz.',
      '[\"Doğrulanmış hesap rozeti\"]','red_tick',0,0,1,0,'#ef3340','fas fa-check',-10
    WHERE NOT EXISTS (SELECT 1 FROM store_products WHERE type='red_tick');

    CREATE TABLE IF NOT EXISTS subscriptions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id BIGINT REFERENCES store_products(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      started_at TIMESTAMP DEFAULT NOW(),
      expires_at TIMESTAMP NOT NULL,
      is_active INTEGER DEFAULT 1,
      order_id BIGINT,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS store_orders (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id BIGINT REFERENCES store_products(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      product_type TEXT NOT NULL,
      amount NUMERIC(10,2) NOT NULL,
      currency TEXT DEFAULT 'TRY',
      status TEXT NOT NULL DEFAULT 'pending',
      shopier_order_id TEXT DEFAULT '',
      platform_order_id TEXT UNIQUE NOT NULL,
      payment_data TEXT DEFAULT '{}',
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    -- Varsayılan mağaza ürünleri (sadece yoksa ekle)
    INSERT INTO store_products (name, description, features, type, price, original_price, duration_days, visible, badge_color, badge_icon, sort_order)
    SELECT * FROM (VALUES
      (
        'VIP Üyelik',
        '30 günlük VIP üyelik. Özel rozet, öncelikli destek ve daha fazlası.',
        '["Özel VIP rozeti","Öncelikli destek","VIP üye kanallarına erişim","Özel profil çerçevesi"]',
        'vip',
        49.99::NUMERIC,
        NULL::NUMERIC,
        30,
        1,
        '#f59e0b',
        'fas fa-star',
        1
      ),
      (
        'Plus Üyelik',
        '30 günlük Plus üyelik. Gelişmiş özellikler ve ayrıcalıklar.',
        '["Özel Plus rozeti","Reklamsız deneyim","Plus üye ayrıcalıkları","Özel profil teması"]',
        'plus',
        29.99::NUMERIC,
        NULL::NUMERIC,
        30,
        1,
        '#8b5cf6',
        'fas fa-gem',
        2
      ),
      (
        'Admin Üyelik',
        '30 günlük yönetici erişimi. Tüm yönetim araçlarına tam erişim.',
        '["Tam yönetici erişimi","Tüm üye özelliklerini içerir","Gelişmiş moderasyon araçları","Özel Admin rozeti"]',
        'admin',
        99.99::NUMERIC,
        NULL::NUMERIC,
        30,
        1,
        '#ef4444',
        'fas fa-shield-alt',
        3
      )
    ) AS v(name, description, features, type, price, original_price, duration_days, visible, badge_color, badge_icon, sort_order)
    WHERE NOT EXISTS (SELECT 1 FROM store_products LIMIT 1);



    INSERT INTO store_products (name, description, features, type, price, duration_days, visible, badge_color, badge_icon, sort_order)
    SELECT 'Müzik Reklamı Boost', 'Ses reklamını reklam havuzunda öne çıkarır.', '["Reklam havuzunda öncelik","Daha fazla gösterim"]', 'ad_boost', 39.99, 30, 1, '#dc2626', 'fas fa-music', 4
    WHERE NOT EXISTS (SELECT 1 FROM store_products WHERE type='ad_boost');

    CREATE TABLE IF NOT EXISTS artist_applications (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      genre TEXT NOT NULL,
      sample_song_url TEXT NOT NULL,
      sample_song_file TEXT DEFAULT '',
      note TEXT DEFAULT '',
      status TEXT DEFAULT 'pending',
      reviewed_by BIGINT,
      reviewed_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS songs (
      id BIGSERIAL PRIMARY KEY,
      uploader_id BIGINT NOT NULL,
      song_type TEXT NOT NULL DEFAULT 'own',
      title TEXT NOT NULL,
      artist_name TEXT NOT NULL,
      distributor TEXT DEFAULT '',
      genre TEXT DEFAULT '',
      lyrics TEXT DEFAULT '',
      lyrics_timed JSONB NOT NULL DEFAULT '[]'::jsonb,
      cover_url TEXT DEFAULT '',
      audio_url TEXT NOT NULL,
      share_reason TEXT DEFAULT '',
      play_count INTEGER DEFAULT 0,
      slug TEXT UNIQUE,
      status TEXT DEFAULT 'active',
      published_at TIMESTAMP DEFAULT NOW(),
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(uploader_id) REFERENCES users(id) ON DELETE SET NULL
    );
    ALTER TABLE songs ADD COLUMN IF NOT EXISTS ban_reason TEXT DEFAULT '';
    ALTER TABLE songs ADD COLUMN IF NOT EXISTS ban_until TIMESTAMP;
    ALTER TABLE songs ADD COLUMN IF NOT EXISTS remastered_audio_url TEXT DEFAULT '';
    ALTER TABLE songs ADD COLUMN IF NOT EXISTS lyrics_timed JSONB NOT NULL DEFAULT '[]'::jsonb;
    -- Şarkı kaynağı: 'file' = yüklenen mp3, 'youtube' = YouTube videosu
    ALTER TABLE songs ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'file';
    ALTER TABLE songs ADD COLUMN IF NOT EXISTS youtube_id TEXT DEFAULT '';
    CREATE INDEX IF NOT EXISTS idx_songs_youtube_id ON songs(youtube_id) WHERE youtube_id <> '';

    CREATE TABLE IF NOT EXISTS song_recommendations (
      id BIGSERIAL PRIMARY KEY,
      song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      recommended_song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(song_id, recommended_song_id),
      CHECK(song_id <> recommended_song_id)
    );
    CREATE INDEX IF NOT EXISTS idx_song_recommendations_song
      ON song_recommendations(song_id, position, created_at);

    -- Müzik içi ses reklamları ve kullanıcı başına zorunlu reklam durumu
    CREATE TABLE IF NOT EXISTS music_ads (
      id BIGSERIAL PRIMARY KEY,
      portal_code CHAR(6) UNIQUE NOT NULL,
      title TEXT NOT NULL,
      site_url TEXT DEFAULT '',
      audio_url TEXT NOT NULL,
      cover_url TEXT DEFAULT '',
      priority INTEGER DEFAULT 0,
      boost_points INTEGER DEFAULT 0,
      active INTEGER DEFAULT 1,
      play_count INTEGER DEFAULT 0,
      click_count INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS music_ad_states (
      user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      completed_song_count INTEGER DEFAULT 0,
      listening_date DATE NOT NULL DEFAULT CURRENT_DATE,
      pending_ad_id BIGINT REFERENCES music_ads(id) ON DELETE SET NULL,
      pending_ad_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      ad_started_at TIMESTAMP,
      updated_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE music_ad_states ADD COLUMN IF NOT EXISTS listening_date DATE NOT NULL DEFAULT CURRENT_DATE;
    ALTER TABLE music_ad_states ADD COLUMN IF NOT EXISTS pending_ad_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

    CREATE TABLE IF NOT EXISTS music_listen_sessions (
      id UUID PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      last_position_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
      listened_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
      last_ping_at TIMESTAMP NOT NULL DEFAULT NOW(),
      listening_date DATE NOT NULL DEFAULT CURRENT_DATE,
      counted_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_music_listen_sessions_user_song_date
      ON music_listen_sessions(user_id, song_id, listening_date, created_at DESC);
    CREATE TABLE IF NOT EXISTS music_ad_listens (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      listening_date DATE NOT NULL DEFAULT CURRENT_DATE,
      listened_seconds DOUBLE PRECISION NOT NULL,
      counted_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY(user_id, song_id, listening_date)
    );

    -- Reals video reklamları. Reklamlar normal Reals içeriklerinden ayrıdır:
    -- kendi panel kodları, istatistikleri, etkileşim ayarları ve yayın sıklıkları vardır.
    CREATE TABLE IF NOT EXISTS reals_ads (
      id BIGSERIAL PRIMARY KEY,
      portal_code CHAR(6) UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      site_url TEXT NOT NULL,
      video_url TEXT NOT NULL,
      cover_url TEXT DEFAULT '',
      show_likes INTEGER NOT NULL DEFAULT 1,
      allow_comments INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 0,
      frequency_mode TEXT NOT NULL DEFAULT 'count' CHECK (frequency_mode IN ('count','time')),
      frequency_value INTEGER NOT NULL DEFAULT 3 CHECK (frequency_value > 0),
      frequency_unit TEXT NOT NULL DEFAULT 'reals' CHECK (frequency_unit IN ('reals','minutes','hours')),
      view_count INTEGER NOT NULL DEFAULT 0,
      click_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS cover_url TEXT DEFAULT '';
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS show_likes INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS allow_comments INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS active INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS priority INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS frequency_mode TEXT NOT NULL DEFAULT 'count';
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS frequency_value INTEGER NOT NULL DEFAULT 3;
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS frequency_unit TEXT NOT NULL DEFAULT 'reals';
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS click_count INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE reals_ads ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();
    CREATE INDEX IF NOT EXISTS idx_reals_ads_active_priority ON reals_ads(active, priority DESC, created_at DESC);

    -- Admin tarafından kullanıcıya verilen reklam panelleri.
    -- ad_id iki reklam tablosu arasında polimorfik olduğu için ad_type ile birlikte tutulur.
    CREATE TABLE IF NOT EXISTS ad_panel_assignments (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ad_type TEXT NOT NULL CHECK (ad_type IN ('music','reals')),
      ad_id BIGINT NOT NULL,
      portal_code CHAR(6) NOT NULL,
      assigned_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      assigned_by_admin_username TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(user_id, ad_type, ad_id)
    );
    CREATE INDEX IF NOT EXISTS idx_ad_panel_assignments_user
      ON ad_panel_assignments(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ad_panel_assignments_ad
      ON ad_panel_assignments(ad_type, ad_id);

    CREATE TABLE IF NOT EXISTS reals_ad_likes (
      id BIGSERIAL PRIMARY KEY,
      ad_id BIGINT NOT NULL REFERENCES reals_ads(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(ad_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS reals_ad_comments (
      id BIGSERIAL PRIMARY KEY,
      ad_id BIGINT NOT NULL REFERENCES reals_ads(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS reals_ad_comment_likes (
      id BIGSERIAL PRIMARY KEY,
      comment_id BIGINT NOT NULL REFERENCES reals_ad_comments(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(comment_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS playlists (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      public_id TEXT UNIQUE,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      emoji TEXT DEFAULT '🎵',
      cover_url TEXT DEFAULT '',
      is_public INTEGER DEFAULT 1,
      created_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS playlist_songs (
      id BIGSERIAL PRIMARY KEY,
      playlist_id BIGINT NOT NULL,
      song_id BIGINT NOT NULL,
      position INTEGER DEFAULT 0,
      added_at TIMESTAMP DEFAULT NOW(),
      FOREIGN KEY(playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
      FOREIGN KEY(song_id) REFERENCES songs(id) ON DELETE CASCADE,
      UNIQUE(playlist_id, song_id)
    );
    ALTER TABLE playlists ADD COLUMN IF NOT EXISTS public_id TEXT;
    ALTER TABLE playlists ADD COLUMN IF NOT EXISTS emoji TEXT DEFAULT '🎵';
    ALTER TABLE playlists ADD COLUMN IF NOT EXISTS cover_url TEXT DEFAULT '';
    ALTER TABLE playlists ADD COLUMN IF NOT EXISTS is_public INTEGER DEFAULT 1;
    -- Eski kayıtlarda public_id boşsa, URL'de sıralı veritabanı ID'si görünmesin.
    -- Hash deterministik olduğu için migration her açılışta güvenle tekrar çalışabilir.
    UPDATE playlists
      SET public_id = 'id' || substr(md5('playlist:' || id::text), 1, 8)
      WHERE public_id IS NULL OR btrim(public_id) = '';
    CREATE UNIQUE INDEX IF NOT EXISTS playlists_public_id_unique ON playlists(public_id) WHERE public_id IS NOT NULL;

    -- Playlist istatistikleri -------------------------------------------------
    -- Sarkilarin suresi: tarayici parcayi acinca ogrendigi sureyi bildirir,
    -- boylece playlistin toplam suresi hesaplanabilir.
    ALTER TABLE songs ADD COLUMN IF NOT EXISTS duration_seconds INTEGER NOT NULL DEFAULT 0;
    -- Bir sarkinin O PLAYLIST icinde kac kez dinlendigi (sarkinin genel
    -- play_count'undan ayri tutulur).
    ALTER TABLE playlist_songs ADD COLUMN IF NOT EXISTS play_count INTEGER NOT NULL DEFAULT 0;

    -- Playliste goz atan benzersiz kisiler. viewer_key: uye ise "u<id>",
    -- misafir ise tarayicida saklanan rastgele anahtar.
    CREATE TABLE IF NOT EXISTS playlist_views (
      id BIGSERIAL PRIMARY KEY,
      playlist_id BIGINT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      viewer_key TEXT NOT NULL,
      first_seen TIMESTAMP DEFAULT NOW(),
      last_seen TIMESTAMP DEFAULT NOW(),
      UNIQUE(playlist_id, viewer_key)
    );
    CREATE INDEX IF NOT EXISTS idx_playlist_views_playlist ON playlist_views(playlist_id);

    -- Su an playlisti dinleyenler. Istemci 20 saniyede bir haber verir,
    -- 60 saniyeden eski kayitlar "canli" sayilmaz.
    CREATE TABLE IF NOT EXISTS playlist_listeners (
      id BIGSERIAL PRIMARY KEY,
      playlist_id BIGINT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      viewer_key TEXT NOT NULL,
      last_seen TIMESTAMP DEFAULT NOW(),
      UNIQUE(playlist_id, viewer_key)
    );
    CREATE INDEX IF NOT EXISTS idx_playlist_listeners_seen ON playlist_listeners(playlist_id, last_seen);

    CREATE TABLE IF NOT EXISTS group_channels (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      icon TEXT DEFAULT 'fas fa-hashtag',
      description TEXT DEFAULT '',
      is_default INTEGER DEFAULT 0,
      can_view_history INTEGER DEFAULT 1,
      can_write INTEGER DEFAULT 1,
      visibility TEXT DEFAULT 'all',
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(group_id, name)
    );
    CREATE INDEX IF NOT EXISTS idx_group_channels_group ON group_channels(group_id);
    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS icon TEXT DEFAULT 'fas fa-hashtag';
    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS is_default INTEGER DEFAULT 0;
    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS can_view_history INTEGER DEFAULT 1;
    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS can_write INTEGER DEFAULT 1;
    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS visibility TEXT DEFAULT 'all';
    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS created_by BIGINT REFERENCES users(id) ON DELETE SET NULL;

    CREATE TABLE IF NOT EXISTS group_channel_messages (
      id BIGSERIAL PRIMARY KEY,
      channel_id BIGINT NOT NULL REFERENCES group_channels(id) ON DELETE CASCADE,
      user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      edited_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_group_channel_messages_channel ON group_channel_messages(channel_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS group_approval_systems (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT NOT NULL UNIQUE REFERENCES groups(id) ON DELETE CASCADE,
      is_enabled INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE group_approval_systems ADD COLUMN IF NOT EXISTS is_enabled INTEGER DEFAULT 0;
    ALTER TABLE group_approval_systems ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();
    ALTER TABLE group_approval_systems ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

    CREATE TABLE IF NOT EXISTS group_approval_requests (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT DEFAULT 'pending',
      requested_at TIMESTAMP DEFAULT NOW(),
      reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMP,
      rejection_reason TEXT DEFAULT '',
      UNIQUE(group_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_group_approval_requests_pending ON group_approval_requests(group_id, status);

    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS moderators_can_manage INTEGER DEFAULT 0;
    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS moderators_can_write INTEGER DEFAULT 0;
    ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();
    INSERT INTO group_channels (group_id, name, icon, is_default, created_by)
      SELECT g.id, 'genel', 'fas fa-hashtag', 1, g.owner_id
      FROM groups g
      WHERE NOT EXISTS (SELECT 1 FROM group_channels gc WHERE gc.group_id = g.id);
    UPDATE group_channels SET can_write=1 WHERE can_write IS NULL;
  `);

  // ---------------------------------------------------------------------
  // DAYANIKLI GOCLER
  // Yukaridaki dev blok TEK bir SQL cagrisidir: icindeki herhangi bir ifade
  // hata verirse PostgreSQL tamamini geri alir ve hicbir yeni sutun/tablo
  // olusmaz. Bu yuzden yeni eklenenler asagida TEK TEK, kendi hata
  // yakalayicilariyla calisir; biri patlasa digerleri yine uygulanir.
  // ---------------------------------------------------------------------
  const resilientSteps = [
    // Hikayedeki sarki sozu etiketi: { stil, renk, x, y, boyut }
    'ALTER TABLE stories ADD COLUMN IF NOT EXISTS lyrics_sticker JSONB',
    // Hikaye botlari: yoneticinin olusturdugu, uyeligi ve profili olmayan hikaye hesaplari.
    `CREATE TABLE IF NOT EXISTS story_bots (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL, username TEXT NOT NULL, avatar_url TEXT NOT NULL DEFAULT '',
      is_active SMALLINT NOT NULL DEFAULT 1, always_new SMALLINT NOT NULL DEFAULT 0,
      expires_at TIMESTAMP, position INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(), updated_at TIMESTAMP NOT NULL DEFAULT NOW())`,
    `CREATE TABLE IF NOT EXISTS story_bot_items (
      id BIGSERIAL PRIMARY KEY,
      bot_id BIGINT NOT NULL REFERENCES story_bots(id) ON DELETE CASCADE,
      media_url TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0,
      view_count INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT NOW())`,
    "CREATE INDEX IF NOT EXISTS idx_story_bot_items_bot ON story_bot_items(bot_id, position)",
    `CREATE TABLE IF NOT EXISTS story_bot_views (
      item_id BIGINT NOT NULL REFERENCES story_bot_items(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      viewed_at TIMESTAMP NOT NULL DEFAULT NOW(), PRIMARY KEY (item_id, user_id))`,
    // Gruplar: her mesaj bir kanala ait. Eski mesajlar varsayilan kanala baglanir.
    "ALTER TABLE group_members ADD COLUMN IF NOT EXISTS inbox_muted_until TIMESTAMP",
    "ALTER TABLE group_members ADD COLUMN IF NOT EXISTS inbox_mute_forever SMALLINT NOT NULL DEFAULT 0",
    "ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS channel_id BIGINT REFERENCES group_channels(id) ON DELETE CASCADE",
    "ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS is_pinned SMALLINT NOT NULL DEFAULT 0",
    "ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMP",
    "ALTER TABLE group_messages ADD COLUMN IF NOT EXISTS deleted_for_all SMALLINT NOT NULL DEFAULT 0",
    // Kanal ve kategori adlari serbest: ayni ad da olabilir.
    "ALTER TABLE group_channels DROP CONSTRAINT IF EXISTS group_channels_group_id_name_key",
    "ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS channel_kind TEXT NOT NULL DEFAULT 'text'",
    "ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS icon_ozel SMALLINT NOT NULL DEFAULT 0",
    `UPDATE group_channels SET is_default=1 WHERE id IN (
       SELECT MIN(c.id) FROM group_channels c GROUP BY c.group_id HAVING MAX(COALESCE(c.is_default,0))=0)`,
    // Kanal mesajlari eskiden ayri bir tablodaydi; oraya yazilmis bir sey varsa kaybolmasin.
    `INSERT INTO group_messages (group_id, channel_id, user_id, content, image_url, edited_at, created_at)
     SELECT c.group_id, c.id, g.user_id, g.content, COALESCE(g.image_url,''), g.edited_at, g.created_at
     FROM group_channel_messages g JOIN group_channels c ON c.id=g.channel_id
     WHERE NOT EXISTS (SELECT 1 FROM group_messages m WHERE m.channel_id=g.channel_id
       AND m.user_id IS NOT DISTINCT FROM g.user_id AND m.created_at=g.created_at)
     ORDER BY g.id`,
    `UPDATE group_messages m SET channel_id=c.id FROM group_channels c
      WHERE m.channel_id IS NULL AND c.group_id=m.group_id AND c.is_default=1`,
    "CREATE INDEX IF NOT EXISTS idx_group_messages_kanal ON group_messages(channel_id, id DESC)",
    // Sohbet arka plan resmi: genel (tum sohbetler) + sohbete ozel. Yalnizca koyan gorur.
    "ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS wallpaper_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS wallpaper_enabled SMALLINT NOT NULL DEFAULT 1",
    "ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS wallpaper_x REAL NOT NULL DEFAULT 50",
    "ALTER TABLE dm_user_settings ADD COLUMN IF NOT EXISTS wallpaper_y REAL NOT NULL DEFAULT 50",
    `CREATE TABLE IF NOT EXISTS dm_conversation_wallpapers (
      conversation_id BIGINT NOT NULL REFERENCES dm_conversations(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mode TEXT NOT NULL DEFAULT 'image',
      url TEXT NOT NULL DEFAULT '',
      x REAL NOT NULL DEFAULT 50,
      y REAL NOT NULL DEFAULT 50,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (conversation_id, user_id)
    )`,
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS show_listening SMALLINT NOT NULL DEFAULT 1",
    // === Muzik motoru: dinleme sinyalleri ve dinleyici tepkileri ===
    `CREATE TABLE IF NOT EXISTS song_traits (
      song_id BIGINT PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
      mood TEXT NOT NULL DEFAULT 'nötr', genre TEXT NOT NULL DEFAULT 'diğer',
      energy REAL NOT NULL DEFAULT 0.5, valence REAL NOT NULL DEFAULT 0.5, confidence REAL NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'auto', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS music_signals (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
      guest_key TEXT NOT NULL DEFAULT '',
      song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      listened_seconds REAL NOT NULL DEFAULT 0,
      duration_seconds REAL NOT NULL DEFAULT 0,
      completion REAL NOT NULL DEFAULT 0,
      end_reason TEXT NOT NULL DEFAULT '',
      is_success BOOLEAN NOT NULL DEFAULT FALSE,
      is_skip BOOLEAN NOT NULL DEFAULT FALSE,
      source TEXT NOT NULL DEFAULT 'diger',
      pool TEXT NOT NULL DEFAULT '',
      device TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    "CREATE INDEX IF NOT EXISTS idx_music_signals_kisi ON music_signals(user_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_music_signals_sarki ON music_signals(song_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_music_signals_zaman ON music_signals(created_at DESC)",
    `CREATE TABLE IF NOT EXISTS music_feedback (
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      until TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, song_id)
    )`,
    // === Muzik reklamlari: kampanya > set > reklam ve gosterim olcumu ===
    `CREATE TABLE IF NOT EXISTS music_ad_campaigns (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL, advertiser TEXT NOT NULL DEFAULT '', objective TEXT NOT NULL DEFAULT 'bilinirlik',
      status TEXT NOT NULL DEFAULT 'paused', start_at TIMESTAMPTZ, end_at TIMESTAMPTZ,
      goal_impressions INTEGER NOT NULL DEFAULT 0, daily_impressions INTEGER NOT NULL DEFAULT 0,
      budget_amount DOUBLE PRECISION NOT NULL DEFAULT 0, cpm DOUBLE PRECISION NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    `CREATE TABLE IF NOT EXISTS music_ad_sets (
      id BIGSERIAL PRIMARY KEY,
      campaign_id BIGINT NOT NULL REFERENCES music_ad_campaigns(id) ON DELETE CASCADE,
      name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', priority INTEGER NOT NULL DEFAULT 5,
      rotation TEXT NOT NULL DEFAULT 'even', pacing TEXT NOT NULL DEFAULT 'even',
      cap_day INTEGER NOT NULL DEFAULT 5, cap_week INTEGER NOT NULL DEFAULT 0, cap_month INTEGER NOT NULL DEFAULT 0,
      free_minutes INTEGER NOT NULL DEFAULT 0, targeting JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    "ALTER TABLE music_ads ADD COLUMN IF NOT EXISTS set_id BIGINT REFERENCES music_ad_sets(id) ON DELETE SET NULL",
    "ALTER TABLE music_ads ADD COLUMN IF NOT EXISTS sequence INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE music_ads ADD COLUMN IF NOT EXISTS cta_text TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE music_ads ADD COLUMN IF NOT EXISTS duration_seconds INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE music_ad_states ADD COLUMN IF NOT EXISTS ad_clock_at TIMESTAMPTZ",
    "ALTER TABLE music_ad_states ADD COLUMN IF NOT EXISTS free_until TIMESTAMPTZ",
    `CREATE TABLE IF NOT EXISTS music_ad_events (
      id BIGSERIAL PRIMARY KEY, token UUID NOT NULL UNIQUE,
      ad_id BIGINT NOT NULL REFERENCES music_ads(id) ON DELETE CASCADE,
      set_id BIGINT, campaign_id BIGINT,
      user_id BIGINT REFERENCES users(id) ON DELETE CASCADE, guest_key TEXT NOT NULL DEFAULT '',
      song_id BIGINT, genre TEXT NOT NULL DEFAULT '', mood TEXT NOT NULL DEFAULT '', device TEXT NOT NULL DEFAULT '',
      hour SMALLINT NOT NULL DEFAULT 0, cpm DOUBLE PRECISION NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), started_at TIMESTAMPTZ, q25_at TIMESTAMPTZ, q50_at TIMESTAMPTZ, q75_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ, clicked_at TIMESTAMPTZ, error_at TIMESTAMPTZ
    )`,
    "CREATE INDEX IF NOT EXISTS idx_mae_kisi ON music_ad_events(user_id, started_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_mae_misafir ON music_ad_events(guest_key, started_at DESC) WHERE guest_key <> ''",
    "CREATE INDEX IF NOT EXISTS idx_mae_reklam ON music_ad_events(ad_id, started_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_mae_kampanya ON music_ad_events(campaign_id, started_at)",
    "CREATE INDEX IF NOT EXISTS idx_mae_zaman ON music_ad_events(created_at DESC)",
    "ALTER TABLE song_traits ADD COLUMN IF NOT EXISTS work_key TEXT NOT NULL DEFAULT ''",
    "CREATE INDEX IF NOT EXISTS idx_song_traits_eser ON song_traits(work_key)",
    "ALTER TABLE song_traits ADD COLUMN IF NOT EXISTS classifier_version INTEGER NOT NULL DEFAULT 0",
    "CREATE INDEX IF NOT EXISTS idx_song_traits_surum ON song_traits(classifier_version)",
    // === Hesap uzerinden calma: cihazlar ve ortak durum (Spotify Connect benzeri) ===
    `CREATE TABLE IF NOT EXISTS playback_devices (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL,
      device_key TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT 'Cihaz',
      kind TEXT NOT NULL DEFAULT 'web',
      standalone SMALLINT NOT NULL DEFAULT 0,
      last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_pbdev_tek ON playback_devices(user_id, device_key)",
    "CREATE INDEX IF NOT EXISTS idx_pbdev_gorulme ON playback_devices(user_id, last_seen DESC)",
    `CREATE TABLE IF NOT EXISTS playback_state (
      user_id BIGINT PRIMARY KEY,
      device_id BIGINT,
      song_id BIGINT,
      position_ms INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      is_playing SMALLINT NOT NULL DEFAULT 0,
      volume REAL NOT NULL DEFAULT 1,
      shuffle SMALLINT NOT NULL DEFAULT 0,
      repeat_one SMALLINT NOT NULL DEFAULT 0,
      queue JSONB NOT NULL DEFAULT '[]'::jsonb,
      queue_index INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    // 30 gundur gorulmeyen cihazlari temizle
    "DELETE FROM playback_devices WHERE last_seen < NOW() - INTERVAL '30 days'",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_background_hidden SMALLINT NOT NULL DEFAULT 0",
    // Yetkili yetkileri (Admin Yonetimi ekrani bunlari yazar)
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_music_filter INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_run_security_scan INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_view_admin_access INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_firewall INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_studio INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_newspapers INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_playlists INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_nsfw INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_ads INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_shop INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_view_reports INTEGER DEFAULT 0",
    "ALTER TABLE admin_permissions ADD COLUMN IF NOT EXISTS can_manage_notifications INTEGER DEFAULT 0",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_rotation INTEGER DEFAULT 1",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_panel_slug TEXT",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_admin_panel_slug ON users(admin_panel_slug) WHERE admin_panel_slug IS NOT NULL",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_role TEXT DEFAULT ''",
    "ALTER TABLE songs ADD COLUMN IF NOT EXISTS duration_seconds INTEGER NOT NULL DEFAULT 0",

    // Panel erisim kaydi
    `CREATE TABLE IF NOT EXISTS admin_access_log (
       id BIGSERIAL PRIMARY KEY, event TEXT NOT NULL, username TEXT DEFAULT '',
       user_id BIGINT, success INTEGER DEFAULT 0, is_super_admin INTEGER DEFAULT 0,
       reason TEXT DEFAULT '', ip TEXT DEFAULT '', device TEXT DEFAULT '',
       operating_system TEXT DEFAULT '', browser TEXT DEFAULT '', country TEXT DEFAULT '',
       city TEXT DEFAULT '', session_token TEXT DEFAULT '', user_agent TEXT DEFAULT '',
       created_at TIMESTAMP DEFAULT NOW())`,
    "CREATE INDEX IF NOT EXISTS idx_admin_access_log_time ON admin_access_log(created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_admin_access_log_event ON admin_access_log(event, created_at DESC)",

    // Akilli Algoritma
    `CREATE TABLE IF NOT EXISTS music_filter_entries (
       id BIGSERIAL PRIMARY KEY, youtube_id TEXT NOT NULL UNIQUE, title TEXT DEFAULT '',
       channel TEXT DEFAULT '', mode TEXT NOT NULL DEFAULT 'block', reason TEXT DEFAULT '',
       created_by TEXT DEFAULT '', created_at TIMESTAMP DEFAULT NOW())`,
    "CREATE INDEX IF NOT EXISTS idx_music_filter_mode ON music_filter_entries(mode, created_at DESC)",
    `CREATE TABLE IF NOT EXISTS music_filter_log (
       id BIGSERIAL PRIMARY KEY, youtube_id TEXT NOT NULL, title TEXT DEFAULT '',
       channel TEXT DEFAULT '', reason TEXT DEFAULT '', source TEXT DEFAULT '',
       created_at TIMESTAMP DEFAULT NOW())`,
    "CREATE INDEX IF NOT EXISTS idx_music_filter_log_time ON music_filter_log(created_at DESC)",

    // Guvenlik taramasi
    `CREATE TABLE IF NOT EXISTS security_scans (
       id BIGSERIAL PRIMARY KEY, mode TEXT NOT NULL DEFAULT 'manual',
       started_at TIMESTAMP DEFAULT NOW(), finished_at TIMESTAMP, duration_ms INTEGER DEFAULT 0,
       files_scanned INTEGER DEFAULT 0, bytes_scanned BIGINT DEFAULT 0,
       critical_count INTEGER DEFAULT 0, warning_count INTEGER DEFAULT 0,
       info_count INTEGER DEFAULT 0, changed_count INTEGER DEFAULT 0,
       status TEXT DEFAULT 'running', error TEXT DEFAULT '', started_by TEXT DEFAULT '')`,
    "CREATE INDEX IF NOT EXISTS idx_security_scans_time ON security_scans(started_at DESC)",
    `CREATE TABLE IF NOT EXISTS security_scan_findings (
       id BIGSERIAL PRIMARY KEY,
       scan_id BIGINT NOT NULL REFERENCES security_scans(id) ON DELETE CASCADE,
       severity TEXT NOT NULL DEFAULT 'info', category TEXT DEFAULT '',
       file_path TEXT DEFAULT '', line_number INTEGER, title TEXT DEFAULT '',
       detail TEXT DEFAULT '', created_at TIMESTAMP DEFAULT NOW())`,
    "CREATE INDEX IF NOT EXISTS idx_security_findings_scan ON security_scan_findings(scan_id, severity)",
    `CREATE TABLE IF NOT EXISTS security_file_hashes (
       file_path TEXT PRIMARY KEY, sha256 TEXT NOT NULL,
       size_bytes BIGINT DEFAULT 0, seen_at TIMESTAMP DEFAULT NOW())`,

    // Dinleme gecmisi suzgecleri
    "CREATE INDEX IF NOT EXISTS idx_user_song_plays_song ON user_song_plays(user_id, song_id)",

    // Video gorunurlugu
    "ALTER TABLE videos ADD COLUMN IF NOT EXISTS visibility TEXT DEFAULT 'public'",
    "ALTER TABLE videos ADD COLUMN IF NOT EXISTS is_suspended INTEGER DEFAULT 0",
    "ALTER TABLE videos ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMP",
    "ALTER TABLE videos ADD COLUMN IF NOT EXISTS suspended_reason TEXT DEFAULT ''",
    // === ETIKET (#) VE ONERI MOTORU ===
    // Her icerik turu icin etiketler tek tabloda tutulur; boylece reals,
    // video, foto, konu, kitap ve sarki ayni sistemi paylasir.
    `CREATE TABLE IF NOT EXISTS content_hashtags (
      id BIGSERIAL PRIMARY KEY,
      content_type TEXT NOT NULL,
      content_id BIGINT NOT NULL,
      tag TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_content_hashtags_uniq ON content_hashtags(content_type, content_id, tag)",
    "CREATE INDEX IF NOT EXISTS idx_content_hashtags_tag ON content_hashtags(tag)",
    "CREATE INDEX IF NOT EXISTS idx_content_hashtags_content ON content_hashtags(content_type, content_id)",
    `CREATE TABLE IF NOT EXISTS hashtag_stats (
      tag TEXT PRIMARY KEY,
      usage_count BIGINT NOT NULL DEFAULT 0,
      view_count BIGINT NOT NULL DEFAULT 0,
      last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      is_blocked SMALLINT NOT NULL DEFAULT 0
    )`,
    "CREATE INDEX IF NOT EXISTS idx_hashtag_stats_pop ON hashtag_stats(is_blocked, usage_count DESC)",
    // Kullanicinin hangi etikete ne kadar ilgi gosterdigi (ogrenilen profil).
    `CREATE TABLE IF NOT EXISTS user_tag_affinity (
      user_id INTEGER NOT NULL,
      tag TEXT NOT NULL,
      score REAL NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, tag)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_user_tag_affinity_user ON user_tag_affinity(user_id, score DESC)",
    // Icerik-icerik benzerligi icin etkilesim izi: "bunu izleyen sunu da izledi".
    `CREATE TABLE IF NOT EXISTS content_engagements (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      content_type TEXT NOT NULL,
      content_id BIGINT NOT NULL,
      weight REAL NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_content_eng_uniq ON content_engagements(user_id, content_type, content_id)",
    "CREATE INDEX IF NOT EXISTS idx_content_eng_item ON content_engagements(content_type, content_id)",
    "CREATE INDEX IF NOT EXISTS idx_content_eng_user ON content_engagements(user_id, content_type)",
    // Gecmis iceriklerdeki #'leri tabloya bir kez aktar. Turkce kucultme icin
    // translate sart: PostgreSQL'in lower('ISPARTA') ciktisi 'isparta' olur,
    // Turkce'de 'ısparta' olmali; istemci tarafi da boyle uretiyor.
    `INSERT INTO content_hashtags (content_type, content_id, tag, source)
     SELECT 'photo', p.id, lower(translate(m.matches[1], 'İI', 'iı')), 'backfill'
     FROM photos p
     CROSS JOIN LATERAL regexp_matches(COALESCE(p.caption,'') || ' ' || COALESCE(p.location,''), '#([[:alnum:]_]{2,80})', 'g') AS m(matches)
     ON CONFLICT (content_type, content_id, tag) DO NOTHING`,
    `INSERT INTO content_hashtags (content_type, content_id, tag, source)
     SELECT CASE WHEN v.is_reals=1 THEN 'reals' ELSE 'video' END, v.id,
            lower(translate(m.matches[1], 'İI', 'iı')), 'backfill'
     FROM videos v
     CROSS JOIN LATERAL regexp_matches(COALESCE(v.title,'') || ' ' || COALESCE(v.description,''), '#([[:alnum:]_]{2,80})', 'g') AS m(matches)
     ON CONFLICT (content_type, content_id, tag) DO NOTHING`,
    `INSERT INTO hashtag_stats (tag, usage_count, last_used_at)
     SELECT tag, COUNT(*), MAX(created_at) FROM content_hashtags GROUP BY tag
     ON CONFLICT (tag) DO UPDATE SET usage_count = GREATEST(hashtag_stats.usage_count, EXCLUDED.usage_count)`,

    // === GRUPLAR: DISCORD DUZENI ===
    // Kanal mesajlari DM mesajlariyla ayni ozelliklere kavusuyor:
    // yanit, coklu gorsel, gif, sarki, sabitleme, silme, tepki.
    "ALTER TABLE group_channel_messages ADD COLUMN IF NOT EXISTS reply_to_id BIGINT",
    "ALTER TABLE group_channel_messages ADD COLUMN IF NOT EXISTS image_urls JSONB NOT NULL DEFAULT '[]'::jsonb",
    "ALTER TABLE group_channel_messages ADD COLUMN IF NOT EXISTS shared_gif_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE group_channel_messages ADD COLUMN IF NOT EXISTS shared_song_id BIGINT",
    "ALTER TABLE group_channel_messages ADD COLUMN IF NOT EXISTS is_pinned SMALLINT NOT NULL DEFAULT 0",
    "ALTER TABLE group_channel_messages ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMP",
    "ALTER TABLE group_channel_messages ADD COLUMN IF NOT EXISTS deleted_for_all SMALLINT NOT NULL DEFAULT 0",
    "CREATE INDEX IF NOT EXISTS idx_gcm_channel_time ON group_channel_messages(channel_id, created_at, id)",
    `CREATE TABLE IF NOT EXISTS group_channel_message_deletions (
      message_id BIGINT NOT NULL REFERENCES group_channel_messages(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL,
      deleted_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (message_id, user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS group_channel_message_reactions (
      id BIGSERIAL PRIMARY KEY,
      message_id BIGINT NOT NULL REFERENCES group_channel_messages(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL,
      emoji TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE (message_id, user_id, emoji)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_gcm_react_msg ON group_channel_message_reactions(message_id)",
    // Kanal kategorileri (Discord'daki gibi baslik altinda gruplanan kanallar)
    `CREATE TABLE IF NOT EXISTS group_channel_categories (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE (group_id, name)
    )`,
    "ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS category_id BIGINT",
    "ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS channel_kind TEXT NOT NULL DEFAULT 'text'",
    "ALTER TABLE group_channels ADD COLUMN IF NOT EXISTS slow_mode_seconds INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE group_channel_categories DROP CONSTRAINT IF EXISTS group_channel_categories_group_id_name_key",
    // Roller: renk, sira, uye listesinde one cikarma ve yetkiler
    `CREATE TABLE IF NOT EXISTS group_roles (
      id BIGSERIAL PRIMARY KEY,
      group_id BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#99aab5',
      position INTEGER NOT NULL DEFAULT 0,
      is_hoisted SMALLINT NOT NULL DEFAULT 0,
      is_default SMALLINT NOT NULL DEFAULT 0,
      permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE (group_id, name)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_group_roles_group ON group_roles(group_id, position DESC)",
    `CREATE TABLE IF NOT EXISTS group_member_roles (
      group_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      role_id BIGINT NOT NULL REFERENCES group_roles(id) ON DELETE CASCADE,
      assigned_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (group_id, user_id, role_id)
    )`,
    "CREATE INDEX IF NOT EXISTS idx_group_member_roles_user ON group_member_roles(group_id, user_id)",
    // Okunmamis rozetleri icin son okunan mesaj
    // === MUZIK ONERI MOTORU: SARKI OZELLIKLERI ===
    `CREATE TABLE IF NOT EXISTS song_traits (
      song_id BIGINT PRIMARY KEY,
      mood TEXT NOT NULL DEFAULT 'nötr',
      genre TEXT NOT NULL DEFAULT 'diğer',
      energy REAL NOT NULL DEFAULT 0.5,
      valence REAL NOT NULL DEFAULT 0.5,
      confidence REAL NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'auto',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
    "CREATE INDEX IF NOT EXISTS idx_song_traits_mood ON song_traits(mood)",
    "CREATE INDEX IF NOT EXISTS idx_song_traits_genre ON song_traits(genre)",

    // === PLAYLIST KUTUPHANESI DUZELTMESI ===
    // Baskasinin listesi kutuphaneye eklenince sarkilari KOPYALANIYORDU:
    // kaynak liste degisince kopya eskimis kaliyordu. Ustelik ayni liste
    // defalarca eklenebiliyor, her biri ayri bir listeymis gibi duruyordu.
    // Artik kayit bir referans; sarkilar her zaman kaynaktan okunuyor.
    // 1) Ayni kaynaktan coklu kayitlarda en eskisi tutulur
    `DELETE FROM playlists p USING playlists tut
      WHERE p.source_playlist_id IS NOT NULL
        AND tut.source_playlist_id = p.source_playlist_id
        AND tut.user_id = p.user_id
        AND tut.id < p.id`,
    // 2) Kopyalarin donmus sarki satirlari artik okunmuyor, temizlenir
    `DELETE FROM playlist_songs ps USING playlists p
      WHERE ps.playlist_id = p.id AND p.source_playlist_id IS NOT NULL`,
    // 3) Bundan sonra ayni liste ikinci kez kaydedilemez
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_playlists_kaynak_tek
       ON playlists (user_id, source_playlist_id)
       WHERE source_playlist_id IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS group_channel_reads (
      channel_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      last_read_message_id BIGINT NOT NULL DEFAULT 0,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (channel_id, user_id)
    )`
  ];

  let resilientFailed = 0;
  for (const statement of resilientSteps) {
    try {
      await query(statement);
    } catch (error) {
      resilientFailed += 1;
      console.error('[göç] adım uygulanamadı:', error.message, '→', statement.slice(0, 80));
    }
  }
  if (resilientFailed) {
    console.error(`[göç] ${resilientFailed} adım uygulanamadı; yukarıdaki satırlara bak.`);
  } else {
    console.log('[göç] tüm ek adımlar uygulandı.');
  }

  // Seed default levels
  const { rows: lvRows } = await query('SELECT COUNT(*) as c FROM levels');
  if (parseInt(lvRows[0].c) === 0) {
    const ins = 'INSERT INTO levels (name,icon,color,min_forums,min_books,min_comments,order_num) VALUES ($1,$2,$3,$4,$5,$6,$7)';
    await query(ins, ['Yeni Üye',   'fas fa-seedling', '#6b7280', 0,  0,  0,   1]);
    await query(ins, ['Aktif Üye',  'fas fa-fire',     '#f97316', 5,  1,  10,  2]);
    await query(ins, ['Katkıcı',    'fas fa-pen',      '#3b82f6', 15, 3,  30,  3]);
    await query(ins, ['Uzman',      'fas fa-crown',    '#8b5cf6', 30, 5,  60,  4]);
    await query(ins, ['Efsane',     'fas fa-dragon',   '#dc2626', 50, 10, 100, 5]);
  }

  // Seed default tags
  const { rows: tagRows } = await query('SELECT COUNT(*) as c FROM tags');
  if (parseInt(tagRows[0].c) === 0) {
    const ins = 'INSERT INTO tags (name,color,is_system) VALUES ($1,$2,1)';
    await query(ins, ['Genel',     '#3b82f6']);
    await query(ins, ['Soru',      '#f97316']);
    await query(ins, ['Tartışma',  '#8b5cf6']);
    await query(ins, ['Haber',     '#dc2626']);
    await query(ins, ['Yardım',    '#10b981']);
    await query(ins, ['Teknoloji', '#06b6d4']);
    await query(ins, ['Sanat',     '#ec4899']);
    await query(ins, ['Edebiyat',  '#6366f1']);
  }

  // Seed admin password
  await query("INSERT INTO settings (key,value) VALUES ('admin_username','Tarator') ON CONFLICT (key) DO NOTHING");
  const { rows: pwRows } = await query("SELECT value FROM settings WHERE key='admin_password'");
  if (pwRows.length === 0) {
    if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12) {
      throw new Error('İlk admin kurulumu için en az 12 karakterlik ADMIN_PASSWORD ayarlanmalı');
    }
    const hash = hashPassword(process.env.ADMIN_PASSWORD);
    await query('INSERT INTO settings (key,value) VALUES ($1,$2)', ['admin_password', hash]);
  }

  // Seed KVKK
  const { rows: kvkkRows } = await query("SELECT value FROM settings WHERE key='kvkk_text'");
  if (kvkkRows.length === 0) {
    await query('INSERT INTO settings (key,value) VALUES ($1,$2)', ['kvkk_text', `KİŞİSEL VERİLERİN KORUNMASI KANUNU (KVKK) AYDINLATMA METNİ

TeaTube olarak, 6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında kişisel verilerinizin işlenmesine ilişkin sizi bilgilendirmek isteriz.

1. VERİ SORUMLUSU
TeaTube platformu, veri sorumlusu sıfatıyla hareket etmektedir.

2. İŞLENEN KİŞİSEL VERİLER
Kullanıcı adı, e-posta adresi, IP adresi, platform içi içerikleriniz (forum gönderileri, kitap sayfaları, grup mesajları) ve hesap güvenliği için Ultra Ban kapsamında IP alt ağı ile tarayıcı özelliklerinden sunucu anahtarı kullanılarak üretilen özetler işlenmektedir.

3. KİŞİSEL VERİLERİN İŞLENME AMACI
Kişisel verileriniz; platform hizmetlerinin sunulması, hesap yönetimi, güvenlik ve sahteciliğin önlenmesi amacıyla işlenmektedir.

4. KİŞİSEL VERİLERİN AKTARILMASI
Kişisel verileriniz yasal yükümlülükler dışında üçüncü kişilerle paylaşılmamaktadır.

5. HAKLARINIZ
KVKK'nın 11. maddesi kapsamında; kişisel verilerinize erişim, düzeltme, silme ve işlemenin kısıtlanmasını talep etme haklarına sahipsiniz.

6. İLETİŞİM
Talepleriniz için platform üzerinden iletişime geçebilirsiniz.`]);
  }

  // Kaydedilen başkasına ait playlistler, kopyayı alan kullanıcıya ait
  // olsa da orijinal sahibini gösterebilmelidir.
  await query(`
    ALTER TABLE playlists ADD COLUMN IF NOT EXISTS source_playlist_id BIGINT;
    CREATE INDEX IF NOT EXISTS idx_playlists_source_playlist_id ON playlists(source_playlist_id);
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS listening_rooms (
      id BIGSERIAL PRIMARY KEY,
      public_id TEXT UNIQUE NOT NULL,
      owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT 'Ortak dinleyiş',
      is_active INTEGER NOT NULL DEFAULT 1,
      allow_requests INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_listening_rooms_owner ON listening_rooms(owner_id, is_active);
    -- Oda bir playlistten baslatildiysa sira bitince o playlistten devam
    -- edilir; bos ise rastgele sarki secilir.
    ALTER TABLE listening_rooms ADD COLUMN IF NOT EXISTS source_playlist_id BIGINT;
    ALTER TABLE listening_rooms ADD COLUMN IF NOT EXISTS auto_continue INTEGER NOT NULL DEFAULT 1;

    CREATE TABLE IF NOT EXISTS listening_room_members (
      room_id BIGINT NOT NULL REFERENCES listening_rooms(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'listener',
      joined_at TIMESTAMP DEFAULT NOW(),
      last_seen TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY(room_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS listening_room_tracks (
      id BIGSERIAL PRIMARY KEY,
      room_id BIGINT NOT NULL REFERENCES listening_rooms(id) ON DELETE CASCADE,
      song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      added_by BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL DEFAULT 'queued',
      position_seconds DOUBLE PRECISION NOT NULL DEFAULT 0,
      started_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    );
    ALTER TABLE listening_room_tracks ADD COLUMN IF NOT EXISTS position_seconds DOUBLE PRECISION NOT NULL DEFAULT 0;
    CREATE INDEX IF NOT EXISTS idx_listening_room_tracks ON listening_room_tracks(room_id, position, id);

    CREATE TABLE IF NOT EXISTS listening_room_requests (
      id BIGSERIAL PRIMARY KEY,
      room_id BIGINT NOT NULL REFERENCES listening_rooms(id) ON DELETE CASCADE,
      song_id BIGINT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      requester_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS listening_room_bans (
      room_id BIGINT NOT NULL REFERENCES listening_rooms(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scope TEXT NOT NULL DEFAULT 'room',
      created_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY(room_id, user_id, scope)
    );
  `);

  // ===== CIG GIF / ETİKET ARŞİVİ =====
  await query(`
    CREATE TABLE IF NOT EXISTS cig_gifs (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      media_url TEXT NOT NULL,
      media_type TEXT NOT NULL DEFAULT 'gif',
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      byte_size INTEGER NOT NULL DEFAULT 0,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      use_count INTEGER NOT NULL DEFAULT 0,
      deleted_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_cig_gifs_user ON cig_gifs(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cig_gifs_live ON cig_gifs(created_at DESC);

    CREATE TABLE IF NOT EXISTS cig_gif_keywords (
      gif_id BIGINT NOT NULL REFERENCES cig_gifs(id) ON DELETE CASCADE,
      keyword TEXT NOT NULL,
      PRIMARY KEY (gif_id, keyword)
    );
    CREATE INDEX IF NOT EXISTS idx_cig_gif_keywords_keyword ON cig_gif_keywords(keyword);
  `);

  // Yazım hatası toleranslı arama için pg_trgm; yoksa sunucu ILIKE'a düşer.
  try {
    await query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    await query('CREATE INDEX IF NOT EXISTS idx_cig_gif_keywords_trgm ON cig_gif_keywords USING gin (keyword gin_trgm_ops)');
    console.log('pg_trgm etkin: GIF etiket aramasında yazım hatası toleransı açık.');
  } catch (error) {
    console.warn('pg_trgm kurulamadı, GIF araması basit eşleşmeye düşecek:', error.message);
  }

  // Sohbet kilidi: her konuşma için açılış yöntemi (icon | search)
  await query(`
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS lock_mode_user1 TEXT DEFAULT '';
    ALTER TABLE dm_conversations ADD COLUMN IF NOT EXISTS lock_mode_user2 TEXT DEFAULT '';
  `);

  // ───────────────────────────────────────────────────────────────────────
  // GÜVENLİK DUVARI — olaylar, yasaklar, özel kurallar, izin listesi
  // ───────────────────────────────────────────────────────────────────────
  await query(`
    CREATE TABLE IF NOT EXISTS firewall_events (
      id BIGSERIAL PRIMARY KEY,
      ip TEXT NOT NULL,
      method TEXT DEFAULT '',
      path TEXT DEFAULT '',
      query_string TEXT DEFAULT '',
      host TEXT DEFAULT '',
      referer TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      rule_id TEXT DEFAULT '',
      rule_label TEXT DEFAULT '',
      category TEXT DEFAULT '',
      severity INTEGER DEFAULT 1,
      score INTEGER DEFAULT 0,
      action TEXT DEFAULT 'log',
      matched TEXT DEFAULT '',
      country TEXT DEFAULT '',
      city TEXT DEFAULT '',
      device TEXT DEFAULT '',
      operating_system TEXT DEFAULT '',
      actor TEXT DEFAULT 'anonymous',
      detail TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_firewall_events_created ON firewall_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_firewall_events_ip ON firewall_events(ip);
    CREATE INDEX IF NOT EXISTS idx_firewall_events_category ON firewall_events(category);
    CREATE INDEX IF NOT EXISTS idx_firewall_events_action ON firewall_events(action);

    CREATE TABLE IF NOT EXISTS firewall_bans (
      id SERIAL PRIMARY KEY,
      ip TEXT NOT NULL,
      reason TEXT DEFAULT '',
      category TEXT DEFAULT '',
      score INTEGER DEFAULT 0,
      permanent BOOLEAN DEFAULT FALSE,
      expires_at TIMESTAMPTZ,
      created_by TEXT DEFAULT 'auto',
      hit_count INTEGER DEFAULT 1,
      active BOOLEAN DEFAULT TRUE,
      note TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      released_at TIMESTAMPTZ
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_firewall_bans_active_ip ON firewall_bans(ip) WHERE active;
    CREATE INDEX IF NOT EXISTS idx_firewall_bans_created ON firewall_bans(created_at DESC);

    CREATE TABLE IF NOT EXISTS firewall_rules (
      id SERIAL PRIMARY KEY,
      label TEXT NOT NULL,
      category TEXT DEFAULT 'custom',
      target TEXT DEFAULT 'any',
      pattern TEXT NOT NULL,
      flags TEXT DEFAULT 'i',
      score INTEGER,
      action TEXT,
      enabled BOOLEAN DEFAULT TRUE,
      created_by TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS firewall_allowlist (
      id SERIAL PRIMARY KEY,
      ip TEXT NOT NULL UNIQUE,
      note TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    -- IP ↔ kayıtlı kullanıcı eşleştirmesi için indeksler (güvenlik duvarı paneli
    -- yasaklı/şüpheli bir IP'ye hangi hesabın bağlı olduğunu bu sütunlardan bulur).
    CREATE INDEX IF NOT EXISTS idx_login_events_ip ON login_events(ip);
    CREATE INDEX IF NOT EXISTS idx_login_events_ip_pattern ON login_events(ip text_pattern_ops);
    CREATE INDEX IF NOT EXISTS idx_users_ip ON users(ip);
    CREATE INDEX IF NOT EXISTS idx_sessions_ip ON sessions(ip);
    CREATE INDEX IF NOT EXISTS idx_firewall_bans_active ON firewall_bans(active) WHERE active;
  `);

  console.log('PostgreSQL bağlantısı ve tablolar hazır.');
}

module.exports = { query, pool, initDb };
