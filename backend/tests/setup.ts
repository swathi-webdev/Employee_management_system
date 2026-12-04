process.env.NODE_ENV = 'test';
process.env.PORT = '4001';
process.env.DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://DB_USER:DB_PASSWORD@localhost:5432/task_management_test';
process.env.JWT_SECRET = 'test-secret-key-minimum-32-characters-long-12345';
process.env.CORS_ORIGIN = 'http://localhost:3000';
