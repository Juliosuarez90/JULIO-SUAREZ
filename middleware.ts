import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublicPath = request.nextUrl.pathname.startsWith("/login");

  if (!user && !isPublicPath) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  // API Route Handlers (/api/*) are excluded: they authenticate their own
  // callers via an explicit `Authorization: Bearer <token>` header (see
  // app/api/usuarios/route.ts), not via the `@supabase/ssr` session cookie
  // this middleware reads. Without this exclusion, a cookie-less API
  // request (the normal case for a bearer-token client) would get
  // redirected to /login before ever reaching the route handler.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.json|icons|api/).*)"],
};
