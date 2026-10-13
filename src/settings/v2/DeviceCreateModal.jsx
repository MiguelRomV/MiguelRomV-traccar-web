import Modal from "../../common/components/v2/Modal";
export default function DeviceCreateModal({ open, onClose }) {
  return <Modal open={open} onClose={onClose} title="Nuevo dispositivo"><p>Configura el nuevo dispositivo.</p></Modal>;
}
