import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
    try {
        const authorization = request.headers.get('authorization');
        if (!authorization?.startsWith('Bearer ')) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const token = authorization.slice(7);
        const supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
            { global: { headers: { Authorization: `Bearer ${token}` } } }
        );
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        if (authError || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { data: profile, error: profileError } = await supabase.from('users').select('role').eq('id', user.id).single();
        if (profileError || profile?.role !== 'faculty') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        const declaredLength = Number(request.headers.get('content-length'));
        if (declaredLength > 11 * 1024 * 1024) return NextResponse.json({ error: 'File too large' }, { status: 413 });

        const formData = await request.formData();
        const file = formData.get("file") as File;
        const subject = formData.get("subject") as string;
        const unit = formData.get("unit") as string;

        if (!(file instanceof File) || typeof subject !== 'string' || !/^[a-zA-Z0-9 .&()-]{1,100}$/.test(subject) || typeof unit !== 'string' || !/^[1-9][0-9]?$/.test(unit)) {
            return NextResponse.json(
                { error: "Missing required fields" },
                { status: 400 }
            );
        }

        if (file.size > 10 * 1024 * 1024 || file.type !== 'application/pdf' || await file.slice(0, 5).text() !== '%PDF-') {
            return NextResponse.json({ error: 'A valid PDF up to 10 MB is required' }, { status: 400 });
        }
        const fileName = `${crypto.randomUUID()}.pdf`;
        const filePath = `${subject}/unit-${unit}/${fileName}`;

        // Upload to Supabase Storage
        const { error: uploadError } = await supabase.storage
            .from("notes")
            .upload(filePath, file);

        if (uploadError) {
            console.error("Upload error:", uploadError);
            return NextResponse.json(
                { error: "Failed to upload file" },
                { status: 500 }
            );
        }

        // Get Public URL
        const {
            data: { publicUrl },
        } = supabase.storage.from("notes").getPublicUrl(filePath);

        // Save to Database
        const { data: note, error: dbError } = await supabase
            .from("notes")
            .insert({
                subject,
                unit: parseInt(unit),
                filename: file.name,
                file_url: publicUrl,
            })
            .select()
            .single();

        if (dbError) {
            console.error("Database error:", dbError);
            await supabase.storage.from('notes').remove([filePath]);
            return NextResponse.json(
                { error: "Failed to save note metadata" },
                { status: 500 }
            );
        }

        return NextResponse.json({ success: true, note });
    } catch (error) {
        console.error("Unexpected error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
