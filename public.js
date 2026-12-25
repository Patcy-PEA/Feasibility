/* Public site: exports are ordinary browser downloads, and projects stay in the visitor's own browser. */
window.claude = {
  use: async (name) => (name !== 'downloads' ? null : {
    async save({ filename, data }) {
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    },
  }),
};
