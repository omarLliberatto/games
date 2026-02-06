import { Request } from 'express';
import { UAParser } from 'ua-parser-js';

export function getClientDeviceType(request: Request) {
  const userAgent = request.headers['user-agent'];
  const parser = new UAParser(userAgent);
  const result = parser.getResult();
  const device = result.device.type ? 'mobile' : 'desktop'
  console.log('DETECTED DEVICE TYPE', device)
  return device;
}
