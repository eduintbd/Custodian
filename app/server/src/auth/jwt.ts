import jwt from 'jsonwebtoken'

export interface SessionClaims {
  sub: number
  username: string
  roles: string[]
  /** Which entity this user acts for. Drives fund visibility. */
  scopeType: 'amc' | 'trustee' | 'custodian'
  scopeEntityId: number | null
}

export function signSession(claims: SessionClaims, secret: string): string {
  return jwt.sign(claims, secret, { expiresIn: '12h' })
}

/** Throws if the token is expired, tampered with, or signed by another key. */
export function verifySession(token: string, secret: string): SessionClaims {
  // jwt.verify returns string | JwtPayload; the double assertion is required
  // because JwtPayload does not structurally overlap with SessionClaims.
  return jwt.verify(token, secret) as unknown as SessionClaims
}
