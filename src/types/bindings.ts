export type Bindings = {
  DB: D1Database;
  IMAGES: R2Bucket;
  OPENAI_API_KEY: string;
  DISCORD_WEBHOOK: string;
  SPOTIFY_CLIENT_ID: string;
  SPOTIFY_CLIENT_SECRET: string;
  REFRESH_TOKEN: string;
  DISCORD_TOKEN: string;
  DISCORD_PUBLIC_KEY: string;
  DISCORD_APPLICATION_ID: string;
  ANNICT_API_TOKEN: string;
  MCP_URL_KEY: string;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  GITHUB_DISPATCH_TOKEN: string;
  ALLOWED_GITHUB_IDS: string;
  ALLOWED_REDIRECT_ORIGINS: string;
  COOKIE_DOMAIN: string;
  SITE_REPOSITORY: string;
  SITE_DEPLOY_WORKFLOW: string;
};

export type AdminUser = {
  githubId: number;
  login: string;
  avatarUrl: string | null;
};

export type AdminEnv = {
  Bindings: Bindings;
  Variables: { user: AdminUser };
};
