module.exports = {
  testEnvironment: 'node',
  // перед усіма тестами: застосувати міграції до тестової бази
  globalSetup: './test/helpers/globalSetup.js',
  testMatch: ['**/test/**/*.test.js'],
  collectCoverageFrom: ['src/**/*.js', '!src/server.js'],
  testTimeout: 15000,
};
