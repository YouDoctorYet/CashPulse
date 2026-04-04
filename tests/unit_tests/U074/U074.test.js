const path = require('path');
const fs = require('fs');

const merchant_normalizer = require(path.resolve('electron-app/src/main/modules/merchant_normalizer/merchant_normalizer.js'));
const cleanBankDescription = merchant_normalizer.cleanBankDescription;

const log_dir = path.resolve('logs');
if (!fs.existsSync(log_dir)) fs.mkdirSync(log_dir, { recursive: true });

const today_str = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const log_file = path.join(log_dir, 'test_U074_' + today_str + '.log');

function writeLog(test_name, status, detail)
{
    const timestamp = new Date().toISOString();
    const line = '[' + timestamp + '] [TEST] [U074] [' + status + '] ' + test_name;
    const full_line = detail ? line + ' | ' + detail : line;
    fs.appendFileSync(log_file, full_line + '\n');
}

describe('Description cleaner strips all known noise patterns', function()
{
    test('strips ID: followed by alphanumeric characters', function()
    {
        const test_name = 'strips ID: followed by alphanumeric characters';
        const input = 'CHASE CREDIT CRD AUTOPAY ID:XXXXXXXXXXX13529';
        const result = cleanBankDescription(input);
        expect(result).not.toContain('ID:');
        expect(result).not.toContain('XXXXXXXXXXX13529');
        writeLog(test_name, 'PASS', '');
    });

    test('strips INDN: followed by text', function()
    {
        const test_name = 'strips INDN: followed by text';
        const input = 'CHASE CREDIT CRD DES:AUTOPAY ID:XXXXXXXXXXX13529 INDN:WANG ZUN CO ID:XXXX392';
        const result = cleanBankDescription(input);
        expect(result).not.toContain('INDN:');
        expect(result).not.toContain('WANG ZUN');
        writeLog(test_name, 'PASS', '');
    });

    test('strips CO ID: pattern', function()
    {
        const test_name = 'strips CO ID: pattern';
        const input = 'SOME PAYMENT CO ID:XXXX392';
        const result = cleanBankDescription(input);
        expect(result).not.toContain('CO ID:');
        expect(result).not.toContain('XXXX392');
        writeLog(test_name, 'PASS', '');
    });

    test('strips DES: prefix', function()
    {
        const test_name = 'strips DES: prefix';
        const input = 'CHASE CREDIT CRD DES:AUTOPAY';
        const result = cleanBankDescription(input);
        expect(result).not.toContain('DES:');
        expect(result).toContain('Autopay');
        writeLog(test_name, 'PASS', '');
    });

    test('strips PPD suffix', function()
    {
        const test_name = 'strips PPD suffix';
        const input = 'EMPLOYER INC PAYROLL PPD';
        const result = cleanBankDescription(input);
        expect(result).not.toMatch(/\bPPD\b/i);
        writeLog(test_name, 'PASS', '');
    });

    test('strips CCD suffix', function()
    {
        const test_name = 'strips CCD suffix';
        const input = 'VENDOR PAYMENT CCD';
        const result = cleanBankDescription(input);
        expect(result).not.toMatch(/\bCCD\b/i);
        writeLog(test_name, 'PASS', '');
    });

    test('strips WEB suffix', function()
    {
        const test_name = 'strips WEB suffix';
        const input = 'ONLINE BILL PAY WEB';
        const result = cleanBankDescription(input);
        expect(result).not.toMatch(/\bWEB\b$/i);
        writeLog(test_name, 'PASS', '');
    });

    test('collapses double spaces after stripping', function()
    {
        const test_name = 'collapses double spaces after stripping';
        const input = 'CHASE  CREDIT  CRD  ID:ABC123';
        const result = cleanBankDescription(input);
        expect(result).not.toContain('  ');
        writeLog(test_name, 'PASS', '');
    });

    test('title-cases all-uppercase results', function()
    {
        const test_name = 'title-cases all-uppercase results';
        const input = 'CHASE CREDIT CRD AUTOPAY';
        const result = cleanBankDescription(input);
        expect(result).toBe('Chase Credit Crd Autopay');
        writeLog(test_name, 'PASS', '');
    });

    test('handles full noisy bank string with all patterns', function()
    {
        const test_name = 'handles full noisy bank string with all patterns';
        const input = 'CHASE CREDIT CRD DES:AUTOPAY ID:XXXXXXXXXXX13529 INDN:WANG ZUN CO ID:XXXX392';
        const result = cleanBankDescription(input);
        expect(result).not.toContain('ID:');
        expect(result).not.toContain('INDN:');
        expect(result).not.toContain('DES:');
        expect(result).not.toContain('CO ID:');
        expect(result).not.toContain('XXXXXXXXXXX');
        expect(result.length).toBeGreaterThan(0);
        expect(result).not.toContain('  ');
        writeLog(test_name, 'PASS', '');
    });

    test('returns null for null input', function()
    {
        const test_name = 'returns null for null input';
        const result = cleanBankDescription(null);
        expect(result).toBeNull();
        writeLog(test_name, 'PASS', '');
    });

    test('returns empty string for empty input', function()
    {
        const test_name = 'returns empty string for empty input';
        const result = cleanBankDescription('');
        expect(result).toBe('');
        writeLog(test_name, 'PASS', '');
    });

    test('does not alter clean descriptions', function()
    {
        const test_name = 'does not alter clean descriptions';
        const input = 'Netflix';
        const result = cleanBankDescription(input);
        expect(result).toBe('Netflix');
        writeLog(test_name, 'PASS', '');
    });
});
