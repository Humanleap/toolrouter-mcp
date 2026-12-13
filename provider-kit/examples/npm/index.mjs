// The registry receives the public package name. No package code is downloaded or run.
export async function latest_version({ name }) {
  const source = 'https://registry.npmjs.org/' + encodeURIComponent(name) + '/latest';
  const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Registry returned HTTP ' + response.status);
  const release = await response.json();
  if (release.name !== name) throw new Error('Unexpected package name');
  return { name, version: release.version, source };
}
