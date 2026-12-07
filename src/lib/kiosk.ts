/** Booth mode: the page was opened with ?kiosk=1 (one laptop, many visitors in a row). */
export const isKiosk = (): boolean => new URLSearchParams(window.location.search).get('kiosk') === '1'
