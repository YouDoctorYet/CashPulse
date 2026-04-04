const path = require('path');

module.exports = {
    testMatch: [
        '<rootDir>/tests/**/*.test.js',
        '<rootDir>/tests/**/*.spec.js'
    ],
    testPathIgnorePatterns: [
        '/node_modules/',
        '<rootDir>/tests/system_tests/'
    ],
    modulePaths: [
        path.join(__dirname, 'electron-app', 'node_modules'),
        path.join(__dirname, 'hosted-backend', 'node_modules')
    ],
    moduleNameMapper: {
        '^better-sqlite3-multiple-ciphers$': path.join(__dirname, 'electron-app', 'node_modules', 'better-sqlite3-multiple-ciphers')
    },
    testTimeout: 30000,
    maxWorkers: 1
};
