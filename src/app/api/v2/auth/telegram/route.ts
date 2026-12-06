import { NextRequest, NextResponse } from 'next/server';
import { getUserByEmail, createUser, updateUserLastLogin } from '@/lib/db';
import { generateToken } from '@/lib/auth';
import crypto from 'node:crypto';
import { TelegramLoginError, verifyTelegramLoginWidget, verifyTelegramMiniApp } from '@/lib/telegram-login';

export async function GET(req: NextRequest) {
    try {
        const userData = verifyTelegramLoginWidget(
            new URL(req.url).search.slice(1),
            process.env.TELEGRAM_BOT_TOKEN,
        );

        const telegramId = userData.id;
        const email = `tg_${telegramId}@telegram.local`;
        let user = await getUserByEmail(email);

        if (!user) {
            const randomPassword = crypto.randomBytes(32).toString('hex');
            user = await createUser(email, crypto.createHash('sha256').update(randomPassword).digest('hex'));
        }

        await updateUserLastLogin(user.id);
        const token = generateToken({ userId: user.id, email: user.email, type: 'user' });

        // Redirect back to dashboard with the token or just set cookie and redirect
        const response = NextResponse.redirect(new URL('/dashboard', req.url));
        response.cookies.set('auth_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7
        });

        return response;
    } catch (error: unknown) {
        if (error instanceof TelegramLoginError) {
            return NextResponse.json({ success: false, error: error.message }, { status: error.status });
        }
        return NextResponse.json({ success: false, error: 'Telegram Login failed' }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        let body: unknown;
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({
                success: false,
                error: { code: 'MISSING_DATA', message: 'Telegram initData is required' }
            }, { status: 400 });
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)
            || !('initData' in body) || typeof body.initData !== 'string' || !body.initData) {
            return NextResponse.json({
                success: false,
                error: { code: 'MISSING_DATA', message: 'Telegram initData is required' }
            }, { status: 400 });
        }

        // The separate client-supplied user object is deliberately never read.
        const userData = verifyTelegramMiniApp(body.initData, process.env.TELEGRAM_BOT_TOKEN);

        const telegramId = userData.id;
        // Create a unique internal email for the Telegram user
        const email = `tg_${telegramId}@telegram.local`;

        let user = await getUserByEmail(email);

        if (!user) {
            // Create user if they don't exist
            // Generate a random secure password hash since they authenticate via Telegram
            const randomPassword = crypto.randomBytes(32).toString('hex');
            // Assuming createUser takes (email, password_hash)
            // You might want to hash this random password using your bcrypt logic, but since it's random and unused:
            const salt = crypto.randomBytes(16).toString('hex');
            const passwordHash = crypto.createHash('sha256').update(randomPassword + salt).digest('hex'); // simple fallback if bcrypt isn't directly here

            user = await createUser(email, passwordHash);
        }

        // Update last login
        await updateUserLastLogin(user.id);

        // Generate token
        const token = generateToken({
            userId: user.id,
            email: user.email,
            type: 'user'
        });

        const response = NextResponse.json({
            success: true,
            data: {
                user: {
                    id: user.id,
                    email: user.email,
                    created_at: user.created_at,
                    last_login: Date.now(),
                    telegramData: userData
                },
                token
            }
        });

        // Set HTTP-only cookie
        response.cookies.set('auth_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 60 * 60 * 24 * 7 // 7 days
        });

        return response;

    } catch (error: unknown) {
        if (error instanceof TelegramLoginError) {
            return NextResponse.json({
                success: false,
                error: { code: error.code, message: error.message }
            }, { status: error.status });
        }
        console.error('Telegram Login error:', error);
        return NextResponse.json({
            success: false,
            error: { code: 'INTERNAL_ERROR', message: 'Telegram Login failed' }
        }, { status: 500 });
    }
}
