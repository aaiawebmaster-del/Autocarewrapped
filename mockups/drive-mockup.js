/**
 * Local stand-in for my.autocare.org/drive (My Report). Mounts the report iframe the same way
 * public/embed.js does — full width, 94vh — plus the journeyLayout flag for the mockup.
 */
const params = new URLSearchParams(window.location.search);
const mount = document.getElementById('autocare-wrapped');
const records = [...document.querySelectorAll('.list-results .list-result')]
  .map((el) => el.textContent.match(/\d{5,9}/)?.[0])
  .filter(Boolean);

if (mount && records.length > 0) {
  const appParams = new URLSearchParams({
    records: records.join(','),
    record: records[0],
    embed: '1',
    journeyLayout: params.get('journeyLayout') ?? 'combined',
  });
  const iframe = document.createElement('iframe');
  iframe.src = `/?${appParams.toString()}`;
  iframe.title = 'Your Year In Review';
  iframe.setAttribute('allow', 'fullscreen');
  Object.assign(iframe.style, {
    border: '0',
    width: '100%',
    maxWidth: '100%',
    display: 'block',
    minHeight: '94vh',
    height: '94vh',
  });
  mount.replaceChildren(iframe);
}
