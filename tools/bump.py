# Give every script in index.html one new cache-busting version and bump the service worker cache name.
import re,time
v=str(int(time.time()))
h=open('index.html').read();h=re.sub(r'(<script src="[^"?]+\?v=)\d+',r'\g<1>'+v,h);open('index.html','w').write(h)
s=open('sw.js').read();s=re.sub(r'sharpline-v(\d+)',lambda m:'sharpline-v'+str(int(m.group(1))+1),s);open('sw.js','w').write(s)
print('version',v)
