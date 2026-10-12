// Logo quán lấy từ DB theo org (M0). Chưa login/chưa có logo → mark trung tính.
// Không dùng ảnh cứng của bất kỳ quán nào ở khu vực đã login.

import Image from "next/image";
import { Music } from "lucide-react";
import { useAuth } from "@/context/auth-context";

export default function OrgLogo({ size = 36 }: { size?: number }) {
  const { org } = useAuth();

  if (org?.logoUrl) {
    return (
      <Image
        src={org.logoUrl}
        alt={org.name}
        width={size}
        height={size}
        className="h-full w-full object-cover"
      />
    );
  }
  return (
    <div className="flex h-full w-full items-center justify-center bg-brand text-white">
      <Music style={{ width: size * 0.5, height: size * 0.5 }} />
    </div>
  );
}
