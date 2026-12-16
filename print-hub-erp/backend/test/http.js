export function requestApi(origin) {
    return async function call(method, path, { body, token, cookie, origin: requestOrigin } = {}) {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = 'Bearer ' + token;
        if (cookie) headers.Cookie = cookie;
        if (requestOrigin) headers.Origin = requestOrigin;
        const res = await fetch(origin + '/api' + path, { method, headers, body: body && JSON.stringify(body) });
        const cookies = res.headers.getSetCookie();
        const header = name => cookies.find(line => line.startsWith(name + '='));
        const pair = name => header(name)?.split(';')[0];
        return {
            status: res.status, data: res.status === 204 || method === 'HEAD' ? null : await res.json(),
            cookie: pair('erpRefresh'), displayCookie: pair('erpDisplay'), counterCookie: pair('erpCounter'),
            set: header('erpRefresh'), headers: res.headers,
        };
    };
}
