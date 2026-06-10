import type { Task } from "@prisma/client";

type TaskFormProps = {
  action: (formData: FormData) => void | Promise<void>;
  task?: Task;
  submitLabel: string;
};

export function TaskForm({ action, task, submitLabel }: TaskFormProps) {
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="ao-label">标题</span>
        <input
          required
          name="title"
          defaultValue={task?.title}
          className="ao-input mt-2"
          placeholder="实现一个可验证的项目任务"
        />
      </label>

      <label className="block">
        <span className="ao-label">描述</span>
        <textarea
          name="description"
          defaultValue={task?.description ?? ""}
          rows={5}
          className="ao-input mt-2"
          placeholder="写清楚要做什么、完成标准、验证方式和约束。"
        />
      </label>

      <label className="block">
        <span className="ao-label">优先级</span>
        <select
          name="priority"
          defaultValue={task?.priority ?? "MEDIUM"}
          className="ao-input mt-2"
        >
          <option value="LOW">低</option>
          <option value="MEDIUM">中</option>
          <option value="HIGH">高</option>
          <option value="URGENT">紧急</option>
        </select>
      </label>

      <button type="submit" className="ao-button-primary">
        {submitLabel}
      </button>
    </form>
  );
}
