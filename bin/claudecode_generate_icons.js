const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const ICON_DIR = path.join(__dirname, '..', 'electron-app', 'resources', 'icons');

const BRAND_R = 26;
const BRAND_G = 26;
const BRAND_B = 46;

function makeCrcTable()
{
    const crc_table = new Uint32Array(256);
    for (let table_index = 0; table_index < 256; table_index++)
    {
        let crc_value = table_index;
        for (let bit_index = 0; bit_index < 8; bit_index++)
        {
            crc_value = (crc_value & 1) ? (0xedb88320 ^ (crc_value >>> 1)) : (crc_value >>> 1);
        }
        crc_table[table_index] = crc_value;
    }
    return crc_table;
}

const CRC_TABLE = makeCrcTable();

function computeCrc32(buffer_data)
{
    let crc_accum = 0xffffffff;
    for (let byte_index = 0; byte_index < buffer_data.length; byte_index++)
    {
        crc_accum = CRC_TABLE[(crc_accum ^ buffer_data[byte_index]) & 0xff] ^ (crc_accum >>> 8);
    }
    return (crc_accum ^ 0xffffffff) >>> 0;
}

function buildPngChunk(chunk_type, chunk_data)
{
    const type_buffer = Buffer.from(chunk_type, 'ascii');
    const length_buffer = Buffer.allocUnsafe(4);
    length_buffer.writeUInt32BE(chunk_data.length, 0);
    const crc_buffer = Buffer.allocUnsafe(4);
    crc_buffer.writeUInt32BE(computeCrc32(Buffer.concat([type_buffer, chunk_data])), 0);
    return Buffer.concat([length_buffer, type_buffer, chunk_data, crc_buffer]);
}

function buildSolidPng(pixel_width, pixel_height, red_value, green_value, blue_value)
{
    const ihdr_data = Buffer.allocUnsafe(13);
    ihdr_data.writeUInt32BE(pixel_width, 0);
    ihdr_data.writeUInt32BE(pixel_height, 4);
    ihdr_data[8] = 8;
    ihdr_data[9] = 2;
    ihdr_data[10] = 0;
    ihdr_data[11] = 0;
    ihdr_data[12] = 0;

    const row_byte_size = 1 + pixel_width * 3;
    const raw_image_data = Buffer.alloc(pixel_height * row_byte_size);

    for (let row_index = 0; row_index < pixel_height; row_index++)
    {
        const row_start = row_index * row_byte_size;
        raw_image_data[row_start] = 0;
        for (let col_index = 0; col_index < pixel_width; col_index++)
        {
            const pixel_offset = row_start + 1 + col_index * 3;
            raw_image_data[pixel_offset] = red_value;
            raw_image_data[pixel_offset + 1] = green_value;
            raw_image_data[pixel_offset + 2] = blue_value;
        }
    }

    const compressed_data = zlib.deflateSync(raw_image_data);

    const png_signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdr_chunk = buildPngChunk('IHDR', ihdr_data);
    const idat_chunk = buildPngChunk('IDAT', compressed_data);
    const iend_chunk = buildPngChunk('IEND', Buffer.alloc(0));

    return Buffer.concat([png_signature, ihdr_chunk, idat_chunk, iend_chunk]);
}

function buildIcoFile(embedded_png)
{
    const ico_header = Buffer.allocUnsafe(6);
    ico_header.writeUInt16LE(0, 0);
    ico_header.writeUInt16LE(1, 2);
    ico_header.writeUInt16LE(1, 4);

    const dir_entry = Buffer.allocUnsafe(16);
    dir_entry[0] = 0;
    dir_entry[1] = 0;
    dir_entry[2] = 0;
    dir_entry[3] = 0;
    dir_entry.writeUInt16LE(1, 4);
    dir_entry.writeUInt16LE(32, 6);
    dir_entry.writeUInt32LE(embedded_png.length, 8);
    dir_entry.writeUInt32LE(6 + 16, 12);

    return Buffer.concat([ico_header, dir_entry, embedded_png]);
}

function buildIcnsFile(embedded_png_512)
{
    const os_type_ic09 = Buffer.from('ic09', 'ascii');
    const entry_total_length = 8 + embedded_png_512.length;
    const entry_length_buffer = Buffer.allocUnsafe(4);
    entry_length_buffer.writeUInt32BE(entry_total_length, 0);

    const file_total_size = 8 + entry_total_length;
    const file_size_buffer = Buffer.allocUnsafe(4);
    file_size_buffer.writeUInt32BE(file_total_size, 0);

    const icns_magic = Buffer.from('icns', 'ascii');

    return Buffer.concat([icns_magic, file_size_buffer, os_type_ic09, entry_length_buffer, embedded_png_512]);
}

const png_512 = buildSolidPng(512, 512, BRAND_R, BRAND_G, BRAND_B);
fs.writeFileSync(path.join(ICON_DIR, 'icon.png'), png_512);
process.stdout.write('Created icon.png (' + png_512.length + ' bytes)\n');

const png_256 = buildSolidPng(256, 256, BRAND_R, BRAND_G, BRAND_B);
const ico_buffer = buildIcoFile(png_256);
fs.writeFileSync(path.join(ICON_DIR, 'icon.ico'), ico_buffer);
process.stdout.write('Created icon.ico (' + ico_buffer.length + ' bytes)\n');

const icns_buffer = buildIcnsFile(png_512);
fs.writeFileSync(path.join(ICON_DIR, 'icon.icns'), icns_buffer);
process.stdout.write('Created icon.icns (' + icns_buffer.length + ' bytes)\n');

process.stdout.write('Placeholder icons generated. Replace with final artwork before distribution.\n');
