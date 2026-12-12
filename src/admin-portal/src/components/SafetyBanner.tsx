import React from 'react';

export const SafetyBanner: React.FC = () => {
  return (
    <div className="safety-banner" role="alert">
      <div>
        <strong>CẢNH BÁO AN TOÀN BẮT BUỘC:</strong> Hệ thống Fire Alert Mobile (FAM) chỉ là{' '}
        <strong>kênh thông báo bổ trợ (supplementary notification channel)</strong>, tuyệt đối{' '}
        <strong>không thay thế</strong> và <strong>không điều khiển ngược</strong> tủ báo cháy trung
        tâm (FACP), còi/đèn báo động hay quy trình sơ tán đã kiểm định.
      </div>
      <span className="badge badge-amber">TRIAL / MVP</span>
    </div>
  );
};
