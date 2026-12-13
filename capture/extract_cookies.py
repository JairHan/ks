#!/usr/bin/env python3
"""Extract cookies from mitmproxy flows.dump for Douyin Lite."""
import json, sys
from collections import OrderedDict
from mitmproxy import io
from mitmproxy.http import HTTPFlow

DUMP = '/Users/jair/Desktop/VibeCoding/ks/capture/flows.dump'
OUT_JSON = '/Users/jair/Desktop/VibeCoding/ks/capture/cookies.json'

TARGET_DOMAINS = ('amemv.com', 'zijieapi.com', 'snssdk.com', 'douyin.com',
                  'bytegecko.com', 'bdurl.net', 'bytedance.com', 'ibyteimg.com',
                  'zjcdn.com', 'douyinstatic.com', 'amemv', 'snssdk')

KEY_COOKIES = ['sessionid', 'sessionid_ss', 'sid_tt', 'sid_guard', 'uid_tt',
               'uid_tt_ss', 'odin_tt', 'install_id', 'ttreq', 'passport_csrf_token',
               'ttwid', 'msToken', 'store-idc', 'store_country', 'iid', 'device_id',
               'mono_uid', 'ssid', 'sid_ucp_v1', 'ssid_ucp_v1', 'passport_assist_token',
               'custom_aid', 'has_logged_in', 'force_login', 'LOGIN_STATUS',
               'douyin_security', 'csrftoken', 'ts', 'timer']


def parse_cookie_header(header):
    jar = OrderedDict()
    if not header:
        return jar
    # TTNet separates cookies with both ';' and ', '
    import re
    for part in re.split(r';|,\s*(?=[A-Za-z_][A-Za-z0-9_\-]*=)', header):
        part = part.strip()
        if '=' in part:
            k, _, v = part.partition('=')
            k = k.strip()
            if k:
                jar[k] = v.strip()
    return jar


def parse_set_cookie(line):
    # name=value; attrs...
    first = line.split(';', 1)[0]
    if '=' in first:
        k, _, v = first.partition('=')
        return k.strip(), v.strip()
    return None, None


def main():
    flows = []
    with open(DUMP, 'rb') as f:
        reader = io.FlowReader(f)
        for fl in reader.stream():
            if isinstance(fl, HTTPFlow):
                flows.append(fl)
    print(f'total flows: {len(flows)}')

    http_flows = [f for f in flows if f.request]
    print(f'http flows: {len(http_flows)}')

    # per-flow cookie info for bytedance domains
    cookie_sources = OrderedDict()   # name -> set of (domain, value)
    set_cookie_detail = []           # list of (host, name, value)
    host_count = {}

    for f in http_flows:
        req = f.request
        host = req.host
        if not any(d in host for d in TARGET_DOMAINS):
            continue
        host_count[host] = host_count.get(host, 0) + 1
        # request cookies
        jar = parse_cookie_header(req.headers.get('cookie'))
        for k, v in jar.items():
            cookie_sources.setdefault(k, OrderedDict())[(host, v)] = True
        # response set-cookie
        if f.response:
            for line in f.response.headers.get_all('set-cookie'):
                name, value = parse_set_cookie(line)
                if name:
                    set_cookie_detail.append((host, name, value))
                    cookie_sources.setdefault(name, OrderedDict())[(host, value)] = True

    print('\n=== bytedance hosts seen ===')
    for h, c in sorted(host_count.items(), key=lambda x: -x[1]):
        print(f'  {h}: {c} requests')

    # summarize key cookies
    result = OrderedDict()
    print('\n=== key cookies ===')
    for name in KEY_COOKIES:
        if name in cookie_sources:
            pairs = list(cookie_sources[name].keys())  # (host, value)
            vals = [v for (_, v) in pairs]
            best = max(set(vals), key=lambda x: vals.count(x))
            domains = sorted(set(h for (h, _) in pairs))
            result[name] = {'value': best, 'domains': domains, 'occurrences': len(vals)}
            show = best if len(best) <= 64 else best[:61] + '...'
            print(f'  {name} = {show}   (hosts: {", ".join(domains[:4])})')

    # all cookies seen
    all_cookies = OrderedDict()
    for name in sorted(cookie_sources.keys()):
        pairs = list(cookie_sources[name].keys())
        vals = [v for (_, v) in pairs]
        best = max(set(vals), key=lambda x: vals.count(x))
        domains = sorted(set(h for (h, _) in pairs))
        all_cookies[name] = {'value': best, 'domains': domains}

    with open(OUT_JSON, 'w') as fjs:
        json.dump({'key_cookies': result, 'all_cookies': all_cookies}, fjs,
                  ensure_ascii=False, indent=2)
    print(f'\nfull detail -> {OUT_JSON}')

    # also dump one full Cookie header example for main api host
    api_hosts = [h for h in host_count if 'api26' in h or 'aweme' in h]
    for f in http_flows:
        if f.request.host in api_hosts and f.request.headers.get('cookie'):
            print(f"\n=== example full Cookie header ({f.request.host} {f.request.path[:60]}) ===")
            print(f.request.headers.get('cookie')[:2000])
            break

if __name__ == '__main__':
    main()
