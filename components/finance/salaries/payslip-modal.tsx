"use client";

import { useState, useEffect } from "react";
import { VoucherPrint } from "@/components/finance/vouchers/voucher-print";
import { getStudioInfo } from "@/app/actions/settings-queries";
import type { StudioInfo } from "@/types/settings";
import { VoucherSheet, VoucherField } from "@/components/finance/vouchers/voucher-sheet";
import { createClient } from "@/lib/supabase/client";
import { format } from "date-fns";
import { getTodayInTimeZone } from "@/lib/studio-date";
import { Printer } from "lucide-react";
import { UnifiedModal } from "@/components/ui/unified-modal";
import { Button } from "@/components/ui/button";
import type { SalaryItem } from "@/types/finance-operations";

interface PayslipTask {
    id: string;
    work_type: string;
    status: string;
    deadline: string;
    cost: number;
    notes: string | null;
    contracts: { contract_code: string } | Array<{ contract_code: string }> | null;
}

interface PayslipModalProps {
    salary: SalaryItem;
    onClose: () => void;
}

export function PayslipModal(props: PayslipModalProps) {
    const { employee_id, year, month } = props.salary;
    return <PayslipContent key={`${employee_id}-${year}-${month}`} {...props} />;
}

function PayslipContent({
    salary,
    onClose,
}: PayslipModalProps) {
    const [studio, setStudio] = useState<StudioInfo | null>(null);
    const [tasks, setTasks] = useState<PayslipTask[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const { employee_id, year, month } = salary;

    useEffect(() => {
        let active = true;
        const fetchDetails = async () => {
            const supabase = createClient();

            const startOfMonth = new Date(year, month - 1, 1).toISOString();
            const endOfMonth = new Date(year, month, 0, 23, 59, 59).toISOString();

            const [{ data, error }, info] = await Promise.all([supabase
                .from("work_tasks")
                .select(
                    `
                    id,
                    work_type,
                    status,
                    deadline,
                    cost,
                    notes,
                    contracts (
                        contract_code
                    )
                `,
                )
                .eq("assigned_to", employee_id)
                .eq("status", "Hoàn thành")
                .gte("deadline", startOfMonth)
                .lte("deadline", endOfMonth), getStudioInfo()]);

            if (error) throw error;
            if (!active) return;
            setStudio(info.success ? info.data : null);
            setTasks((data ?? []) as PayslipTask[]);
            setLoading(false);
        };

        fetchDetails().catch((error) => {
            if (!active) return;
            console.error("Error fetching payslip details:", error);
            setFailed(true);
            setLoading(false);
        });
        return () => { active = false; };
    }, [employee_id, year, month]);

    const totalTaskCost = tasks.reduce((sum, t) => sum + (t.cost || 0), 0);
    const fmt = (amount: number) => new Intl.NumberFormat("vi-VN").format(amount);

    const workLabel = (type: string) => {
        const map: Record<string, string> = {
            PHOTO: "Chụp Ảnh",
            CAMERAMAN: "Quay Phim",
            MAKEUP: "Trang Điểm",
            EDITOR: "Hậu Kỳ",
        };
        return map[type] || type;
    };

    const ready = !loading && !failed;
    const row = (label: string, value: number) => (
        <div className="flex justify-between gap-2 py-1 tabular-nums">
            <span>{label}</span><strong>{fmt(value)}</strong>
        </div>
    );
    const sheet = ready && (
        <VoucherSheet
            title="Phiếu thanh toán lương"
            studio={studio}
            date={`Tháng ${month}/${year}`}
            amount={salary.net_salary}
            amountLabel="Thực lĩnh (Tổng phải trả)"
            signatures={[
                { role: "Người lập phiếu" },
                { role: "Nhân viên xác nhận", name: salary.employee_name },
            ]}
            afterAmount={
                <div>
                    {row("Đã thanh toán", salary.paid_amount)}
                    {salary.remaining_amount > 0 && row("Còn lại", salary.remaining_amount)}
                </div>
            }
        >
            <VoucherField label="Nhân viên">{salary.employee_name}</VoucherField>
            <VoucherField label="Mã NV">{salary.employee_code || "N/A"}</VoucherField>
            <VoucherField label="Chức vụ">{salary.position || "N/A"}</VoucherField>
            <VoucherField label="Ngày in">{getTodayInTimeZone().split("-").reverse().join("/")}</VoucherField>
            <h4 className="mt-4 mb-2 font-bold break-after-avoid">Lương SP / Khoán / KPI</h4>
            {tasks.length ? (
                <table className="w-full text-left text-xs tabular-nums">
                    <thead><tr>
                        <th>Hợp đồng / Công việc</th><th>Hạn</th>
                        <th className="text-right">Tiền (đ)</th>
                    </tr></thead>
                    <tbody>
                        {tasks.map(task => (
                            <tr key={task.id} className="border-t border-gray-300 break-inside-avoid">
                                <td className="py-1 [overflow-wrap:anywhere]">
                                    {(Array.isArray(task.contracts) ? task.contracts[0] : task.contracts)?.contract_code || "Hợp đồng (Không mã)"}
                                    <br />{workLabel(task.work_type)}
                                </td>
                                <td className="px-1 whitespace-nowrap">{task.deadline && format(new Date(task.deadline), "dd/MM")}</td>
                                <td className="text-right">{fmt(task.cost || 0)}</td>
                            </tr>
                        ))}
                        <tr className="border-t border-gray-400 font-bold">
                            <td colSpan={2}>Tổng SP/Khoán</td><td className="text-right">{fmt(totalTaskCost)}</td>
                        </tr>
                    </tbody>
                </table>
            ) : <p>Không có công việc hoàn thành.</p>}
            <section className="mt-4 break-inside-avoid">
                <h4 className="font-bold">Tổng kết (đ)</h4>
                {row("Lương cứng", salary.base_salary)}
                {row("Lương SP/Khoán (+)", salary.product_salary || 0)}
                {salary.bonus > 0 && row("Thưởng (+)", salary.bonus)}
                {salary.penalty > 0 && row("Phạt (−)", -salary.penalty)}
                {row("Tổng thu nhập", salary.total_salary)}
                {salary.advance_payment > 0 && row("Tạm ứng (−)", -salary.advance_payment)}
            </section>
        </VoucherSheet>
    );

    return (
        <>
            <UnifiedModal isOpen onClose={onClose} title="Phiếu lương" size="lg" footer={
                <Button disabled={!ready} onClick={() => window.print()} className="w-full">
                    <Printer className="w-4 h-4 mr-2" />In phiếu lương
                </Button>
            }>
                {loading && <p role="status">Đang tải chi tiết công việc…</p>}
                {failed && <p role="alert">Không tải được chi tiết công việc. Chưa thể in phiếu lương.</p>}
                {sheet}
            </UnifiedModal>
            {ready && <VoucherPrint paper="A4 portrait">{sheet}</VoucherPrint>}
        </>
    );
}
