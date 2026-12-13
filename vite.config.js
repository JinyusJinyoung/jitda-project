import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'remove-editor-bridge-from-production',
      apply: 'build',
      transformIndexHtml(html) {
        return html.replace(/\s*<script src="\/__preview-bridge\.js" data-preview-bridge><\/script>/, '');
      },
    },
  ],
});
