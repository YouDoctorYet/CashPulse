const { defineConfig } = require('electron-vite');
const react = require('@vitejs/plugin-react');
const path = require('path');
const fs = require('fs');

function copyDirectoryRecursive(source_dir, target_dir)
{
  if (!fs.existsSync(source_dir)) return;
  if (!fs.existsSync(target_dir))
  {
    fs.mkdirSync(target_dir, { recursive: true });
  }
  const dir_entries = fs.readdirSync(source_dir, { withFileTypes: true });
  for (const entry_item of dir_entries)
  {
    const source_path = path.join(source_dir, entry_item.name);
    const target_path = path.join(target_dir, entry_item.name);
    if (entry_item.isDirectory())
    {
      copyDirectoryRecursive(source_path, target_path);
    }
    if (entry_item.isFile())
    {
      fs.copyFileSync(source_path, target_path);
    }
  }
}

function copyMainProcessModules()
{
  return {
    name: 'copy-main-process-modules',
    apply: 'build',
    closeBundle: function()
    {
      const project_root = path.resolve(__dirname);
      const source_main = path.join(project_root, 'src', 'main');
      const output_main = path.join(project_root, 'out', 'main');

      const dirs_to_copy = ['modules', 'subsystems', 'ipc'];
      for (const dir_name of dirs_to_copy)
      {
        const source_path = path.join(source_main, dir_name);
        const target_path = path.join(output_main, dir_name);
        copyDirectoryRecursive(source_path, target_path);
      }
    }
  };
}

module.exports = defineConfig({
  main: {
    plugins: [copyMainProcessModules()],
    build: {
      rollupOptions: {
        external: ['better-sqlite3-multiple-ciphers', 'electron', 'electron-updater']
      }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        external: ['electron']
      }
    }
  },
  renderer: {
    plugins: [react()],
    root: './src/renderer/',
    build: {
      rollupOptions: {
        input: './src/renderer/index.html'
      }
    }
  }
});
