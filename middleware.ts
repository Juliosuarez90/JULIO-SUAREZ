import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const isApiPath = request.nextUrl.pathname.startsWith("/api");

  if (isApiPath) {
    // API Route Handlers (/api/*) authenticate their own callers via an
    // explicit `Authorization: Bearer <token>` header (see
    // app/api/usuarios/route.ts), not via the `@supabase/ssr` session
    // cookie the branch below reads — a cookie-less request is the normal
    // case here, not an error condition. But an API path still needs a
    // gate: without one, the next `app/api/*/route.ts` a developer adds
    // would be unauthenticated by default unless they remembered to add
    // their own check, and a redirect to an HTML /login page makes no
    // sense for a JSON caller anyway. So for /api/*, fail closed here on
    // the presence of *some* valid Supabase-issued bearer token — this is
    // a floor, not a replacement for each route's own authorization logic
    // (e.g. this route's separate `perfiles.es_master` check): the route
    // handler still independently re-validates its own token regardless
    // of this check.
    const authHeader = request.headers.get("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : null;

    if (!token) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const bearerClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const {
      data: { user: bearerUser },
      error: bearerError,
    } = await bearerClient.auth.getUser(token);

    if (bearerError || !bearerUser) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    return NextResponse.next({ request });
  }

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
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.json|icons|logo-argreca.png|sw.js).*)"],
};
